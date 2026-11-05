from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class Health(BaseModel):
    status: Literal["ok"] = "ok"
    service: Literal["accesslyn-api"] = "accesslyn-api"


class VersionedHealth(Health):
    version: Literal["v1"] = "v1"


class Identity(BaseModel):
    id: UUID
    email: str | None = None


class Profile(BaseModel):
    id: UUID
    full_name: str | None
    role: Literal["user", "admin"]


class AdminStatus(BaseModel):
    authorized: Literal[True] = True
    role: Literal["admin"] = "admin"
