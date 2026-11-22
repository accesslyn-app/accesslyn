"""Owner-only profile editing and private, normalized avatar photographs."""

import asyncio
import logging
from datetime import datetime
from io import BytesIO
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Request
from PIL import Image, ImageOps
from pydantic import BaseModel, ConfigDict, StringConstraints, field_validator
from starlette.concurrency import run_in_threadpool

from app.api.routes import Caller, SupabaseClient

router = APIRouter(prefix="/api/v1/users/me", tags=["profile"])
log = logging.getLogger(__name__)
BUCKET = "profile-avatars"
MAX_AVATAR_BYTES = 2 * 1024 * 1024
FIELDS = "id,full_name,role,bio,avatar_path,created_at,updated_at"


class ProfileEdit(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)
    ]
    bio: Annotated[str, StringConstraints(strip_whitespace=True, max_length=280)] = ""
    expected_updated_at: datetime

    @field_validator("full_name")
    @classmethod
    def single_line_name(cls, value):
        if any(ord(character) < 32 for character in value):
            raise ValueError("Use a single-line name.")
        return value


class AccountProfile(BaseModel):
    id: UUID
    full_name: str | None
    role: Literal["user", "admin"]
    bio: str
    created_at: datetime
    updated_at: datetime
    avatar_url: str | None = None
    has_avatar: bool = False
    contribution_count: int | None = None


def unavailable():
    return HTTPException(
        503, "Your profile is temporarily unavailable. Please try again."
    )


async def owned_profile(caller, supabase):
    response = await supabase.request(
        "GET",
        "/rest/v1/profiles",
        caller.token,
        params={
            "select": FIELDS,
            "id": f"eq.{caller.identity.id}",
            "limit": "1",
        },
    )
    if not response.is_success:
        raise unavailable()
    try:
        rows = response.json()
        if not isinstance(rows, list):
            raise TypeError
        if not rows:
            raise HTTPException(404, "Profile unavailable.")
        row = rows[0]
        if str(row["id"]) != str(caller.identity.id):
            raise ValueError
        # Validate database data before any avatar operation.
        AccountProfile.model_validate(row)
        path = row.get("avatar_path")
        if path and (
            not path.startswith(f"{caller.identity.id}/") or len(path.split("/")) != 2
        ):
            raise ValueError
        return row
    except (ValueError, KeyError, TypeError):
        raise unavailable() from None


async def serialize(row, caller, supabase):
    async def avatar():
        path = row.get("avatar_path")
        if not path:
            return None
        try:
            response = await supabase.request(
                "POST",
                f"/storage/v1/object/sign/{BUCKET}/{path}",
                caller.token,
                json={"expiresIn": 3600},
            )
            signed = response.json().get("signedURL") if response.is_success else None
            if isinstance(signed, str) and signed.startswith(
                f"/object/sign/{BUCKET}/{path}?"
            ):
                return f"{str(supabase.settings.supabase_url).rstrip('/')}/storage/v1{signed}"
        except (ValueError, TypeError, AttributeError, HTTPException):
            pass
        return None

    async def count():
        try:
            response = await supabase.request(
                "GET",
                "/rest/v1/accessibility_reports",
                caller.token,
                params={
                    "select": "id",
                    "user_id": f"eq.{caller.identity.id}",
                    "limit": "1",
                },
                headers={"Prefer": "count=exact", "Range": "0-0"},
            )
            if response.is_success:
                value = response.headers.get("Content-Range", "").rsplit("/", 1)[-1]
                if value.isdigit():
                    return int(value)
        except HTTPException:
            pass
        return None

    image, contributions = await asyncio.gather(avatar(), count())
    return AccountProfile.model_validate(
        {
            **row,
            "avatar_url": image,
            "has_avatar": bool(row.get("avatar_path")),
            "contribution_count": contributions,
        }
    )


async def save_fields(row, changes, caller, supabase):
    response = await supabase.request(
        "PATCH",
        "/rest/v1/profiles",
        caller.token,
        params={
            "id": f"eq.{caller.identity.id}",
            "updated_at": f"eq.{row['updated_at']}",
            "select": FIELDS,
        },
        headers={"Prefer": "return=representation"},
        json=changes,
    )
    if not response.is_success:
        raise unavailable()
    rows = response.json()
    if not rows:
        raise HTTPException(
            409, "Your profile changed in another window. Refresh before trying again."
        )
    if len(rows) != 1 or str(rows[0].get("id")) != str(caller.identity.id):
        raise unavailable()
    return rows[0]


async def remove_object(path, caller, supabase):
    if path:
        try:
            response = await supabase.request(
                "DELETE",
                f"/storage/v1/object/{BUCKET}",
                caller.token,
                json={"prefixes": [path]},
            )
            if not response.is_success:
                log.warning("An unused profile avatar could not be removed.")
        except HTTPException:
            log.warning("An unused profile avatar could not be removed.")


@router.get("/account")
async def get_account(caller: Caller, supabase: SupabaseClient) -> AccountProfile:
    return await serialize(await owned_profile(caller, supabase), caller, supabase)


@router.patch("/account")
async def edit_account(
    form: ProfileEdit, caller: Caller, supabase: SupabaseClient
) -> AccountProfile:
    row = await owned_profile(caller, supabase)
    if datetime.fromisoformat(row["updated_at"]) != form.expected_updated_at:
        raise HTTPException(
            409, "Your profile changed in another window. Refresh before trying again."
        )
    saved = await save_fields(
        row, {"full_name": form.full_name, "bio": form.bio}, caller, supabase
    )
    return await serialize(saved, caller, supabase)


def normalize_avatar(content):
    try:
        with Image.open(BytesIO(content), formats=["JPEG", "PNG", "WEBP"]) as source:
            if source.width * source.height > 16_000_000 or getattr(
                source, "is_animated", False
            ):
                raise ValueError
            image = ImageOps.exif_transpose(source)
            image = ImageOps.fit(image.convert("RGBA"), (512, 512))
            background = Image.new("RGB", image.size, "white")
            background.paste(image, mask=image.getchannel("A"))
            output = BytesIO()
            # A fresh JPEG has no EXIF/location metadata from the source photo.
            background.save(output, format="JPEG", quality=85)
            return output.getvalue()
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        raise HTTPException(
            415, "Choose a valid, non-animated JPEG, PNG, or WebP photo."
        ) from None


@router.put("/avatar")
async def upload_avatar(
    request: Request, caller: Caller, supabase: SupabaseClient
) -> AccountProfile:
    row = await owned_profile(caller, supabase)
    content = bytearray()
    async for chunk in request.stream():
        if len(content) + len(chunk) > MAX_AVATAR_BYTES:
            raise HTTPException(413, "Profile photos must be 2 MB or smaller.")
        content.extend(chunk)
    image = await run_in_threadpool(normalize_avatar, bytes(content))
    path = f"{caller.identity.id}/{uuid4()}.jpg"
    uploaded = await supabase.request(
        "POST",
        f"/storage/v1/object/{BUCKET}/{path}",
        caller.token,
        content=image,
        headers={
            "Content-Type": "image/jpeg",
            "cache-control": "60",
            "x-upsert": "false",
        },
    )
    if not uploaded.is_success:
        raise unavailable()
    try:
        saved = await save_fields(row, {"avatar_path": path}, caller, supabase)
    except HTTPException:
        await remove_object(path, caller, supabase)
        raise
    await remove_object(row.get("avatar_path"), caller, supabase)
    return await serialize(saved, caller, supabase)


@router.post("/avatar/remove")
async def delete_avatar(caller: Caller, supabase: SupabaseClient) -> AccountProfile:
    row = await owned_profile(caller, supabase)
    saved = await save_fields(row, {"avatar_path": None}, caller, supabase)
    await remove_object(row.get("avatar_path"), caller, supabase)
    return await serialize(saved, caller, supabase)
