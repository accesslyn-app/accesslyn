import asyncio
from datetime import UTC, datetime

from fastapi import HTTPException

from app.ai.evidence import (
    PROMPT_VERSION,
    EvidenceError,
    EvidenceProvider,
    analyze_photo,
)
from app.db.ai_analysis import AnalysisStore

RETRYABLE = {"provider_timeout", "provider_unavailable", "image_unavailable"}


async def process_one(
    store: AnalysisStore, provider: EvidenceProvider, timeout: float
) -> bool:
    job = await store.claim()
    if job is None:
        return False
    try:
        if (job["model_id"], job["model_version"], job["prompt_version"]) != (
            provider.model_id,
            provider.model_version,
            PROMPT_VERSION,
        ):
            raise EvidenceError("provider_unavailable")
        async with asyncio.timeout(35):
            image = await store.photo(job)
        result = await analyze_photo(image, provider, timeout)
    except (EvidenceError, HTTPException, TimeoutError) as error:
        code = str(error) if isinstance(error, EvidenceError) else "image_unavailable"
        if code in RETRYABLE and job["attempt_count"] < 2:
            await store.settle(job, {"status": "queued", "lease_until": None})
        else:
            await store.settle(
                job,
                {
                    "status": "failed",
                    "error_code": code,
                    "lease_until": None,
                    "completed_at": datetime.now(UTC).isoformat(),
                },
            )
    else:
        await store.settle(
            job,
            {
                "status": "completed",
                "findings": result.model_dump(mode="json")["findings"],
                "lease_until": None,
                "completed_at": datetime.now(UTC).isoformat(),
            },
        )
    return True


async def run_analysis_worker(
    store: AnalysisStore, provider: EvidenceProvider, timeout: float
):
    while True:
        try:
            worked = await process_one(store, provider, timeout)
        except HTTPException:
            worked = False
        await asyncio.sleep(0.5 if worked else 2)
