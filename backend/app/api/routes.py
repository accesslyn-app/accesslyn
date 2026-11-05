from typing import Annotated, NamedTuple

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.db.supabase import Supabase, invalid_credentials
from app.schemas.account import AdminStatus, Identity, Profile, VersionedHealth

router = APIRouter(prefix="/api/v1")
bearer = HTTPBearer(auto_error=False)


class VerifiedRequest(NamedTuple):
    identity: Identity
    token: str


def get_supabase(request: Request) -> Supabase:
    return request.app.state.supabase


SupabaseClient = Annotated[Supabase, Depends(get_supabase)]


async def authenticate(
    response: Response,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    supabase: SupabaseClient,
) -> VerifiedRequest:
    if not credentials or len(credentials.credentials) > 8192:
        raise invalid_credentials()
    token = credentials.credentials
    if token.count(".") != 2 or any(not part for part in token.split(".")):
        raise invalid_credentials()
    verified = VerifiedRequest(await supabase.verify(token), token)
    response.headers["Cache-Control"] = "no-store"
    return verified


Caller = Annotated[VerifiedRequest, Depends(authenticate)]


@router.get("/health", tags=["health"])
def health() -> VersionedHealth:
    return VersionedHealth()


@router.get("/auth/me", tags=["auth"])
def identity(caller: Caller) -> Identity:
    return caller.identity


@router.get("/users/me", tags=["users"])
async def profile(caller: Caller, supabase: SupabaseClient) -> Profile:
    return await supabase.profile(caller.identity, caller.token)


async def require_admin(caller: Caller, supabase: SupabaseClient) -> VerifiedRequest:
    try:
        account = await supabase.profile(caller.identity, caller.token)
    except HTTPException as error:
        if error.status_code != 404:
            raise
        raise HTTPException(
            status_code=403, detail="Administrator access required."
        ) from None
    if account.role != "admin":
        raise HTTPException(status_code=403, detail="Administrator access required.")
    return caller


AdminCaller = Annotated[VerifiedRequest, Depends(require_admin)]


@router.get("/admin/status", tags=["admin"])
async def admin_status(_caller: AdminCaller) -> AdminStatus:
    return AdminStatus()
