from urllib.parse import quote
from uuid import UUID, uuid5

from fastapi import HTTPException

from app.db.supabase import Supabase, invalid_credentials
from app.schemas.report import MEASUREMENTS, ReportDetail, ReportInput, ReportSummary

TABLE = "/rest/v1/accessibility_reports"
IMAGES = "/rest/v1/report_images"
STORAGE = "/storage/v1/object"
BUCKET = "report-images"
FIELDS = "id,facility_id,user_id,feature_type,status,created_at,facilities(name)"
DETAIL_FIELDS = FIELDS + ",description,is_available,measurements"


def safe_photo_path(path: str, prefix: str) -> bool:
    if not path.startswith(prefix):
        return False
    name = path[len(prefix) :]
    return bool(
        name
        and name not in (".", "..")
        and not any(char in name for char in ("/", "\\", "%", "?", "#"))
    )


def unavailable() -> HTTPException:
    return HTTPException(503, "Report service temporarily unavailable.")


def not_found() -> HTTPException:
    return HTTPException(404, "Report not found.")


def status_check(response):
    if response.status_code == 401:
        raise invalid_credentials()
    if response.status_code == 403:
        raise not_found()
    if not response.is_success:
        raise unavailable()
    return response


def decode_rows(response):
    try:
        rows = response.json()
        if isinstance(rows, list) and all(isinstance(row, dict) for row in rows):
            return rows
    except ValueError:
        pass
    raise unavailable()


def summary(row):
    return ReportSummary.model_validate(
        {
            **row,
            "facility_name": (row.get("facilities") or {}).get("name"),
        }
    )


def detail(row):
    data = summary(row).model_dump()
    measurements = row.get("measurements")
    allowed = MEASUREMENTS.get(data["feature_type"], set())
    return ReportDetail.model_validate(
        {
            **data,
            "observation": row.get("description"),
            "is_available": row.get("is_available"),
            "measurements": {
                key: value
                for key, value in measurements.items()
                if key in allowed and type(value) in (int, float) and 0 < value <= 10000
            }
            if isinstance(measurements, dict)
            else {},
        }
    )


class Reports:
    def __init__(self, supabase: Supabase, token: str, user_id: UUID):
        self.db = supabase
        self.token = token
        self.user_id = str(user_id)

    async def rows(self, path, **params):
        return decode_rows(
            status_check(await self.db.request("GET", path, self.token, params=params))
        )

    async def get(self, report_id: UUID, *, owned=False):
        params = {"id": f"eq.{report_id}", "select": DETAIL_FIELDS, "limit": 1}
        if owned:
            params["user_id"] = f"eq.{self.user_id}"
        rows = await self.rows(TABLE, **params)
        if not rows:
            raise not_found()
        return rows[0]

    async def history(self, limit, offset):
        rows = await self.rows(
            TABLE,
            select=FIELDS,
            user_id=f"eq.{self.user_id}",
            order="created_at.desc,id.desc",
            limit=limit,
            offset=offset,
        )
        return [summary(row) for row in rows]

    async def create(self, facility_id: UUID, form: ReportInput):
        await self.db.facility_detail(facility_id, self.token)
        values = {
            "id": str(form.request_id),
            "facility_id": str(facility_id),
            "user_id": self.user_id,
            "status": "pending",
            "feature_type": form.feature_type,
            "description": form.observation,
            "is_available": form.is_available,
            "measurements": form.measurements,
        }
        response = await self.db.request(
            "POST",
            TABLE,
            self.token,
            params={"select": DETAIL_FIELDS},
            headers={"Prefer": "return=representation"},
            json=values,
        )
        if response.status_code == 409:
            try:
                existing = await self.get(form.request_id, owned=True)
            except HTTPException as error:
                if error.status_code != 404:
                    raise
                raise HTTPException(
                    409, "Submission identifier already in use."
                ) from None
            if all(
                existing.get(key) == values[key] for key in values if key != "status"
            ):
                return detail(existing)
            raise HTTPException(409, "Submission identifier already in use.")
        rows = decode_rows(status_check(response))
        if len(rows) != 1:
            raise unavailable()
        return detail(rows[0])

    async def upload(self, report_id: UUID, slot: int, content: bytes, mime: str):
        report = await self.get(report_id, owned=True)
        if report["status"] != "pending":
            raise HTTPException(409, "Photos can only be added to a pending report.")

        image_id = str(uuid5(report_id, f"accesslyn-photo-{slot}"))
        path = f"{self.user_id}/{report_id}/{image_id}"
        object_path = f"{STORAGE}/{BUCKET}/{path}"
        uploaded = await self.db.request(
            "POST",
            object_path,
            self.token,
            headers={"Content-Type": mime, "x-upsert": "false"},
            content=content,
        )
        # Supabase Storage can report duplicate objects with HTTP 400 or 409.
        if uploaded.status_code in (400, 409):
            existing = status_check(
                await self.db.request("GET", object_path, self.token)
            )
            if existing.content != content:
                raise HTTPException(
                    409, "This photo slot already contains a different image."
                )
        else:
            status_check(uploaded)

        saved = await self.db.request(
            "POST",
            IMAGES,
            self.token,
            params={"on_conflict": "id"},
            headers={"Prefer": "resolution=ignore-duplicates,return=minimal"},
            json={"id": image_id, "report_id": str(report_id), "storage_path": path},
        )
        status_check(saved)
        return {"id": image_id}

    async def photos(self, report_id: UUID):
        report = await self.get(report_id)
        rows = await self.rows(
            IMAGES,
            select="id,storage_path",
            report_id=f"eq.{report_id}",
            order="created_at,id",
            limit=3,
        )
        prefix = f"{report['user_id']}/{report_id}/"
        origin = str(self.db.settings.supabase_url).rstrip("/")
        images = []
        for row in rows:
            path = row["storage_path"]
            # Allow existing files with safe names. Reject path traversal and encoded delimiters.
            if not safe_photo_path(path, prefix):
                continue

            signed = (
                status_check(
                    await self.db.request(
                        "POST",
                        f"{STORAGE}/sign/{BUCKET}/{quote(path, safe='/')}",
                        self.token,
                        json={"expiresIn": 120},
                    )
                )
                .json()
                .get("signedURL", "")
            )
            expected = f"/object/sign/{BUCKET}/"
            if signed.startswith(f"/storage/v1{expected}"):
                signed = signed.removeprefix("/storage/v1")
            if not signed.startswith(expected):
                raise unavailable()
            images.append({"id": row["id"], "url": f"{origin}/storage/v1{signed}"})
        return images
