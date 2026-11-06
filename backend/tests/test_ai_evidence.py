import asyncio
from io import BytesIO

import pytest
from PIL import Image

from app.ai.evidence import (
    MAX_IMAGE_BYTES,
    EvidenceError,
    MockEvidenceProvider,
    analyze_photo,
    sanitize_photo,
)


def photo():
    image = Image.new("RGB", (8, 8))
    exif = image.getexif()
    exif[270] = "Private description"
    with BytesIO() as output:
        image.save(output, format="JPEG", exif=exif)
        return output.getvalue()


def test_reencodes_photo_without_metadata():
    with Image.open(BytesIO(sanitize_photo(photo()))) as clean:
        assert clean.format == "JPEG"
        assert not clean.getexif()


@pytest.mark.parametrize(
    ("content", "code"),
    [
        (b"not an image", "invalid_image"),
        (bytes(MAX_IMAGE_BYTES + 1), "image_too_large"),
    ],
)
def test_rejects_invalid_images(content, code):
    with pytest.raises(EvidenceError, match=code):
        sanitize_photo(content)


def test_mock_produces_advisory_result():
    result = asyncio.run(analyze_photo(photo(), MockEvidenceProvider()))
    assert result.findings[0].visual_presence == "uncertain"
    assert result.findings[0].requires_human_review is True
    assert result.findings[0].confidence is None


@pytest.mark.parametrize(
    "extra",
    [
        {"feature_type": "unknown"},
        {"confidence": 1.1},
        {"measurements": [{"width_cm": 90}]},
        {"observation": "This facility is legally compliant."},
        {"requires_human_review": False},
    ],
)
def test_rejects_untrusted_provider_fields(extra):
    class Provider(MockEvidenceProvider):
        async def analyze(self, jpeg):
            result = await super().analyze(jpeg)
            result["findings"][0].update(extra)
            return result

    with pytest.raises(EvidenceError, match="invalid_provider_output"):
        asyncio.run(analyze_photo(photo(), Provider()))


def test_provider_timeout_is_sanitized():
    class Provider(MockEvidenceProvider):
        async def analyze(self, jpeg):
            await asyncio.sleep(1)

    with pytest.raises(EvidenceError, match="provider_timeout"):
        asyncio.run(analyze_photo(photo(), Provider(), timeout=0.01))


def test_provider_failure_is_sanitized():
    class Provider(MockEvidenceProvider):
        async def analyze(self, jpeg):
            raise RuntimeError("raw provider error")

    with pytest.raises(EvidenceError, match="^provider_unavailable$"):
        asyncio.run(analyze_photo(photo(), Provider()))


@pytest.mark.parametrize(
    "provider_error,attempt,expected",
    [
        (None, 1, "completed"),
        ("provider_unavailable", 1, "queued"),
        ("provider_unavailable", 2, "failed"),
        ("invalid_image", 1, "failed"),
    ],
)
def test_worker_commits_only_validated_results_and_limits_retries(
    provider_error, attempt, expected
):
    from unittest.mock import AsyncMock

    from app.ai.evidence import PROMPT_VERSION
    from app.db.ai_analysis import AnalysisStore
    from app.workers.ai_analysis import process_one

    provider = MockEvidenceProvider()
    store = AsyncMock(spec=AnalysisStore)
    store.claim.return_value = {
        "id": "job",
        "attempt_count": attempt,
        "model_id": provider.model_id,
        "model_version": provider.model_version,
        "prompt_version": PROMPT_VERSION,
    }
    store.photo.return_value = photo()
    if provider_error == "provider_unavailable":
        provider.analyze = AsyncMock(side_effect=RuntimeError("private exception"))
    elif provider_error == "invalid_image":
        store.photo.return_value = b"invalid"
    assert asyncio.run(process_one(store, provider, 1))
    job, values = store.settle.await_args.args
    assert job["attempt_count"] == attempt
    assert values["status"] == expected
    assert values.get("findings", []) == (
        [
            {
                "feature_type": "wheelchair_ramp",
                "visual_presence": "uncertain",
                "confidence": None,
                "limitations": ["image_only", "no_scale"],
                "requires_human_review": True,
            }
        ]
        if expected == "completed"
        else []
    )
    assert values.get("error_code") == (
        provider_error if expected == "failed" else None
    )


def test_worker_retrieves_only_the_matching_private_object():
    from uuid import UUID

    import httpx

    from app.core.config import Settings
    from app.db.ai_analysis import AnalysisStore
    from app.db.supabase import Supabase

    report, image, owner = (str(UUID(int=value)) for value in (1, 2, 3))
    content = photo()

    def upstream(request):
        assert request.headers["apikey"] == "sb_secret_example"
        assert "authorization" not in request.headers
        if request.url.path == "/rest/v1/report_images":
            assert request.url.params["id"] == f"eq.{image}"
            assert request.url.params["report_id"] == f"eq.{report}"
            return httpx.Response(
                200,
                json=[
                    {
                        "storage_path": f"{owner}/{report}/{image}",
                        "accessibility_reports": {"user_id": owner},
                    }
                ],
            )
        assert (
            request.url.path
            == f"/storage/v1/object/authenticated/report-images/{owner}/{report}/{image}"
        )
        return httpx.Response(200, content=content)

    async def download():
        settings = Settings(
            _env_file=None,
            supabase_url="https://example.supabase.co",
            ai_evidence_enabled=True,
            supabase_worker_key="sb_secret_example",
        )
        async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
            return await AnalysisStore(Supabase(client, settings)).photo(
                {"report_id": report, "image_id": image},
            )

    assert asyncio.run(download()) == content
