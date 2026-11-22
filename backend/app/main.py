import asyncio
from contextlib import asynccontextmanager, suppress

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.ai.evidence import MockEvidenceProvider
from app.api.account_profile import router as account_profile_router
from app.api.ai_analysis import router as ai_analysis_router
from app.api.facilities import router as facilities_router
from app.api.facility_management import router as facility_management_router
from app.api.facility_quality import router as facility_quality_router
from app.api.facility_reconciliation import router as facility_reconciliation_router
from app.api.integration_acceptance import router as integration_acceptance_router
from app.api.moderation import router as moderation_router
from app.api.ontology import router as ontology_router
from app.api.publication import router as publication_router
from app.api.readiness import router as readiness_router
from app.api.reconciliation_readiness import router as reconciliation_readiness_router
from app.api.remediations import router as remediations_router
from app.api.reports import router as reports_router
from app.api.routes import router
from app.api.scoring import router as scoring_router
from app.api.scoring_reviews import router as scoring_reviews_router
from app.api.verification import router as verification_router
from app.api.verification_jobs import router as verification_jobs_router
from app.core.config import Settings, get_settings
from app.db.ai_analysis import AnalysisStore
from app.db.supabase import Supabase
from app.schemas.account import Health
from app.workers.ai_analysis import run_analysis_worker


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        async with httpx.AsyncClient(timeout=5, follow_redirects=False) as client:
            app.state.supabase = Supabase(client, settings)
            worker = None
            if settings.ai_evidence_available:
                worker = asyncio.create_task(
                    run_analysis_worker(
                        AnalysisStore(app.state.supabase),
                        MockEvidenceProvider(),
                        settings.ai_evidence_timeout,
                    )
                )
            try:
                yield
            finally:
                if worker is not None:
                    worker.cancel()
                    with suppress(asyncio.CancelledError):
                        await worker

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
        allow_methods=["GET", "POST", "PUT", "PATCH"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=["X-Result-Count", "X-Limit", "X-Offset"],
    )

    @app.get("/health", tags=["health"])
    def health() -> Health:
        return Health()

    app.include_router(router)
    app.include_router(account_profile_router)
    app.include_router(facilities_router)
    app.include_router(facility_management_router)
    app.include_router(facility_quality_router)
    app.include_router(facility_reconciliation_router)
    app.include_router(integration_acceptance_router)
    app.include_router(reconciliation_readiness_router)
    app.include_router(reports_router)
    app.include_router(moderation_router)
    app.include_router(publication_router)
    app.include_router(ontology_router)
    app.include_router(ai_analysis_router)
    app.include_router(verification_router)
    app.include_router(verification_jobs_router)
    app.include_router(scoring_router)
    app.include_router(scoring_reviews_router)
    app.include_router(readiness_router)
    app.include_router(remediations_router)
    return app


app = create_app()
