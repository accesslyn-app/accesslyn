"""Image sanitization and the advisory evidence provider contract."""

import asyncio
from io import BytesIO
from typing import Annotated, Literal, Protocol

from PIL import Image, ImageOps
from pydantic import BaseModel, ConfigDict, Field, ValidationError

MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_IMAGE_PIXELS = 24_000_000
PROMPT_VERSION = "evidence-v1"
FORMATS = ("JPEG", "PNG", "WEBP")

# These categories are a subset of the published ontology's feature types.
EvidenceFeature = Literal[
    "wheelchair_ramp",
    "accessible_entrance",
    "elevator",
    "tactile_paving",
    "handrail",
    "accessible_toilet",
]
Presence = Literal["present", "possibly_present", "not_visible", "uncertain"]
Limitation = Literal["image_only", "no_scale", "limited_visibility"]


class Finding(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    feature_type: EvidenceFeature
    visual_presence: Presence
    confidence: float | None = Field(default=None, ge=0, le=1, allow_inf_nan=False)
    limitations: list[Limitation] = Field(min_length=1, max_length=3)
    requires_human_review: Literal[True] = True


class Findings(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    findings: Annotated[list[Finding], Field(max_length=6)]


class EvidenceError(Exception):
    """A fixed error code safe to persist and show to an administrator."""


def sanitize_photo(content: bytes) -> bytes:
    if len(content) > MAX_IMAGE_BYTES:
        raise EvidenceError("image_too_large")
    try:
        with Image.open(BytesIO(content), formats=FORMATS) as source:
            if source.width * source.height > MAX_IMAGE_PIXELS:
                raise EvidenceError("image_too_large")
            if getattr(source, "is_animated", False):
                raise EvidenceError("invalid_image")
            photo = ImageOps.exif_transpose(source).convert("RGB")
            photo.thumbnail((1600, 1600))
            # Use fresh pixel storage so no embedded metadata reaches the provider.
            clean = Image.new("RGB", photo.size)
            clean.paste(photo)
            with BytesIO() as output:
                clean.save(output, format="JPEG", quality=85)
                return output.getvalue()
    except Image.DecompressionBombError:
        raise EvidenceError("image_too_large") from None
    except (OSError, ValueError, SyntaxError):
        raise EvidenceError("invalid_image") from None


class EvidenceProvider(Protocol):
    model_id: str
    model_version: str

    async def analyze(self, jpeg: bytes) -> object: ...


class MockEvidenceProvider:
    """Local demonstration adapter. It performs no visual inference."""

    model_id = "accesslyn-mock"
    model_version = "1"

    async def analyze(self, jpeg: bytes) -> object:
        return {
            "findings": [
                {
                    "feature_type": "wheelchair_ramp",
                    "visual_presence": "uncertain",
                    "limitations": ["image_only", "no_scale"],
                }
            ]
        }


async def analyze_photo(
    content: bytes, provider: EvidenceProvider, timeout: float = 15
) -> Findings:
    jpeg = await asyncio.to_thread(sanitize_photo, content)
    try:
        raw = await asyncio.wait_for(provider.analyze(jpeg), timeout)
    except TimeoutError:
        raise EvidenceError("provider_timeout") from None
    except Exception:  # noqa: BLE001 - isolate failures from the provider adapter
        raise EvidenceError("provider_unavailable") from None
    try:
        return Findings.model_validate(raw)
    except ValidationError:
        raise EvidenceError("invalid_provider_output") from None
