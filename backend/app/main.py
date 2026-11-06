from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.facilities import router as facilities_router
from app.api.moderation import router as moderation_router
from app.api.ontology import router as ontology_router
from app.api.publication import router as publication_router
from app.api.reports import router as reports_router
from app.api.routes import router
from app.core.config import Settings, get_settings
from app.db.supabase import Supabase
from app.schemas.account import Health


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        async with httpx.AsyncClient(timeout=5, follow_redirects=False) as client:
            app.state.supabase = Supabase(client, settings)
            yield

    app = FastAPI(
        title="Accesslyn API",
        version="1.0.0",
        docs_url="/docs" if settings.api_docs_enabled else None,
        openapi_url="/openapi.json" if settings.api_docs_enabled else None,
        redoc_url=None,
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.origins,
        allow_methods=["GET", "POST", "PUT"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=["X-Result-Count", "X-Limit", "X-Offset"],
    )

    @app.get("/health", tags=["health"])
    def health() -> Health:
        return Health()

    app.include_router(router)
    app.include_router(facilities_router)
    app.include_router(reports_router)
    app.include_router(moderation_router)
    app.include_router(publication_router)
    app.include_router(ontology_router)
    return app


app = create_app()
