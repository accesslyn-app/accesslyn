from urllib.parse import quote
from uuid import UUID

import httpx
from fastapi import HTTPException

from app.ai.evidence import MAX_IMAGE_BYTES, EvidenceError
from app.db.reports import BUCKET, IMAGES, STORAGE, decode_rows, safe_photo_path
from app.db.supabase import Supabase

JOBS = "/rest/v1/ai_analysis_jobs"
JOB_FIELDS = (
    "id,report_id,image_id,status,model_id,model_version,prompt_version,"
    "created_at,started_at,completed_at,attempt_count,findings,error_code"
)


def unavailable():
    return HTTPException(503, "Evidence analysis is temporarily unavailable.")


class AnalysisStore:
    def __init__(self, db: Supabase):
        self.db = db

    async def request(self, method, path, **kwargs):
        if not self.db.settings.ai_evidence_available:
            raise unavailable()
        return await self.db.worker_request(method, path, **kwargs)

    async def enqueue(self, values: dict) -> UUID:
        response = await self.request(
            "POST", "/rest/v1/rpc/enqueue_ai_analysis", json=values
        )
        if response.status_code == 409:
            raise HTTPException(409, "Analysis is already active for this photo.")
        if response.status_code == 404:
            raise HTTPException(404, "Report not found.")
        if response.status_code == 422:
            raise HTTPException(422, "Select a photo from this report.")
        if response.status_code == 403:
            raise HTTPException(403, "Administrator access required.")
        if not response.is_success:
            raise unavailable()
        try:
            return UUID(response.json())
        except (TypeError, ValueError, AttributeError):
            raise unavailable() from None

    async def claim(self):
        response = await self.request("POST", "/rest/v1/rpc/claim_ai_analysis", json={})
        if not response.is_success:
            raise unavailable()
        rows = decode_rows(response)
        return rows[0] if rows else None

    async def settle(self, job, values):
        response = await self.request(
            "PATCH",
            JOBS,
            params={
                "id": f"eq.{job['id']}",
                "status": "eq.processing",
                "attempt_count": f"eq.{job['attempt_count']}",
            },
            json=values,
        )
        if not response.is_success:
            raise unavailable()

    async def photo(self, job) -> bytes:
        response = await self.request(
            "GET",
            IMAGES,
            params={
                "id": f"eq.{job['image_id']}",
                "report_id": f"eq.{job['report_id']}",
                "select": "storage_path,accessibility_reports!inner(user_id)",
                "limit": 1,
            },
        )
        if not response.is_success:
            raise EvidenceError("image_unavailable")
        rows = decode_rows(response)
        if not rows:
            raise EvidenceError("image_unavailable")
        row = rows[0]
        owner = row["accessibility_reports"]["user_id"]
        path = row["storage_path"]
        if not safe_photo_path(path, f"{owner}/{job['report_id']}/"):
            raise EvidenceError("image_unavailable")
        url, headers = self.db.worker_endpoint(
            f"{STORAGE}/authenticated/{BUCKET}/{quote(path, safe='/')}"
        )
        try:
            async with self.db.client.stream("GET", url, headers=headers) as image:
                if not image.is_success:
                    raise EvidenceError("image_unavailable")
                content = bytearray()
                async for chunk in image.aiter_bytes(chunk_size=64 * 1024):
                    if len(content) + len(chunk) > MAX_IMAGE_BYTES:
                        raise EvidenceError("image_too_large")
                    content.extend(chunk)
        except httpx.RequestError:
            raise EvidenceError("image_unavailable") from None
        return bytes(content)
