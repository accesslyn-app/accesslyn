import base64
import json
from time import time
from uuid import UUID

import httpx
from fastapi import HTTPException
from pydantic import TypeAdapter

from app.core.config import Settings
from app.schemas.account import Identity, Profile
from app.schemas.facility import (
    AccessibilityFeature,
    Facility,
    FacilityDetail,
    FacilityQuery,
)

facility_list = TypeAdapter(list[Facility])
feature_list = TypeAdapter(list[AccessibilityFeature])


def invalid_credentials() -> HTTPException:
    return HTTPException(
        status_code=401,
        detail="A valid access token is required.",
        headers={"WWW-Authenticate": "Bearer"},
    )


def unavailable() -> HTTPException:
    return HTTPException(
        status_code=503, detail="Account service temporarily unavailable."
    )


class Supabase:
    def __init__(self, client: httpx.AsyncClient, settings: Settings):
        self.client = client
        self.settings = settings

    async def request(
        self, method: str, path: str, token: str, *, headers=None, **options
    ) -> httpx.Response:
        url = self.settings.supabase_url
        key = self.settings.supabase_publishable_key
        if not url or url.scheme != "https" or not key:
            raise unavailable()
        try:
            return await self.client.request(
                method,
                f"{str(url).rstrip('/')}{path}",
                headers={
                    "apikey": key,
                    "Authorization": f"Bearer {token}",
                    **(headers or {}),
                },
                **options,
            )
        except httpx.RequestError:
            raise unavailable() from None

    def worker_endpoint(self, path: str) -> tuple[str, dict[str, str]]:
        origin = self.settings.supabase_url
        key = self.settings.supabase_worker_key.get_secret_value()
        if not key or not origin or origin.scheme != "https":
            raise unavailable()
        headers = {"apikey": key}
        if not key.startswith("sb_secret_"):
            headers["Authorization"] = f"Bearer {key}"
        return f"{str(origin).rstrip('/')}{path}", headers

    async def worker_request(self, method: str, path: str, **options) -> httpx.Response:
        url, headers = self.worker_endpoint(path)
        try:
            return await self.client.request(method, url, headers=headers, **options)
        except httpx.RequestError:
            raise unavailable() from None

    async def _get(self, path: str, token: str, **params: str) -> httpx.Response:
        response = await self.request("GET", path, token, params=params)
        if response.status_code in (401, 403):
            if path == "/auth/v1/user" or response.status_code == 401:
                raise invalid_credentials()
            raise HTTPException(status_code=403, detail="Profile access denied.")
        if not response.is_success:
            raise unavailable()
        return response

    async def verify(self, token: str) -> Identity:
        # The project's Auth server verifies the signature with its own signing
        # keys, including legacy symmetric keys. Apply this API's claim checks
        # only after Auth has authenticated the exact same token.
        response = await self._get("/auth/v1/user", token)
        try:
            user = Identity.model_validate(response.json())
        except (ValueError, TypeError):
            raise unavailable() from None

        issuer = self.settings.supabase_jwt_issuer or (
            f"{str(self.settings.supabase_url).rstrip('/')}/auth/v1"
        )
        try:
            _, payload, _ = token.split(".")
            claims = json.loads(
                base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4))
            )
            if not isinstance(claims, dict):
                raise TypeError
            audience = claims.get("aud")
            expires = claims.get("exp")
            if (
                claims.get("iss") != issuer
                or not (
                    audience == self.settings.supabase_jwt_audience
                    or isinstance(audience, list)
                    and self.settings.supabase_jwt_audience in audience
                )
                or type(expires) is not int
                or expires <= time()
                or claims.get("sub") != str(user.id)
            ):
                raise ValueError
        except (ValueError, TypeError):
            raise invalid_credentials() from None
        return user

    async def profile(self, identity: Identity, token: str) -> Profile:
        response = await self._get(
            "/rest/v1/profiles",
            token,
            select="id,full_name,role",
            id=f"eq.{identity.id}",
            limit="1",
        )
        try:
            rows = response.json()
            if not isinstance(rows, list):
                raise TypeError
            if not rows:
                raise HTTPException(status_code=404, detail="Profile unavailable.")
            profile = Profile.model_validate(rows[0])
            if profile.id != identity.id:
                raise ValueError
        except (ValueError, TypeError):
            raise unavailable() from None
        return profile

    async def facilities(self, query: FacilityQuery, token: str) -> list[Facility]:
        params = {
            f"p_{key}": str(value)
            for key, value in query.model_dump(exclude_none=True).items()
        }
        try:
            response = await self._get(
                "/rest/v1/rpc/discover_facilities", token, **params
            )
            rows = facility_list.validate_json(response.content)
            if len(rows) > query.limit:
                raise ValueError
        except HTTPException as error:
            if error.status_code == 401:
                raise
            raise HTTPException(
                status_code=503, detail="Facility directory temporarily unavailable."
            ) from None
        except ValueError:
            raise HTTPException(
                status_code=503, detail="Facility directory returned invalid records."
            ) from None
        return rows

    async def facility_detail(self, facility_id: UUID, token: str) -> FacilityDetail:
        response = await self._get(
            "/rest/v1/facilities",
            token,
            select="id,name,category,address,latitude,longitude,status,description",
            id=f"eq.{facility_id}",
            status="eq.verified",
            limit="1",
        )
        try:
            rows = response.json()
            if not isinstance(rows, list):
                raise TypeError
            if not rows:
                raise HTTPException(status_code=404, detail="Facility not found.")
            facility = FacilityDetail.model_validate(rows[0])
            if facility.id != facility_id:
                raise ValueError
        except (ValueError, TypeError):
            raise unavailable() from None
        return facility

    async def facility_features(
        self, facility_id: UUID, token: str, *, check_facility: bool = True
    ) -> list[AccessibilityFeature]:
        # Check publication first, including for callers who can administer
        # unpublished records through other tools.
        if check_facility:
            await self.facility_detail(facility_id, token)
        response = await self._get(
            "/rest/v1/accessibility_features",
            token,
            select="id,feature_type,is_available,condition,details,published_at,published_fields,facilities!inner(status)",
            facility_id=f"eq.{facility_id}",
            order="feature_type",
            **{"facilities.status": "eq.verified"},
        )
        try:
            return feature_list.validate_json(response.content)
        except ValueError:
            raise unavailable() from None
