"""Run the advisory verification queue with a scoped PostgreSQL login."""

import asyncio
import logging
import signal
from uuid import uuid4

from app.core.config import get_settings
from app.ontology.engine import load_assets
from app.verification.assessment import EvidenceSnapshot, compare

log = logging.getLogger(__name__)


async def process_job(queue, job, timeout=60):
    snapshot = result = error = None
    try:
        async with asyncio.timeout(timeout):
            evidence = await queue.evidence(job)
            if evidence is None:
                error = "report_ineligible"
            else:
                snapshot = EvidenceSnapshot.model_validate(evidence)
                metadata, catalog = load_assets()
                result = compare(snapshot, metadata.ontology_version, catalog)
                if result.input_fingerprint != job["input_fingerprint"]:
                    error = "stale_evidence"
    except TimeoutError:
        error = "timeout"
    except queue.connection_error:
        error = "backend_unavailable"
    except (ValueError, OSError):
        error = "invalid_evidence"
    accepted = await queue.settle(
        job, result if not error else None, snapshot if not error else None, error
    )
    log.info(
        "verification job %s: %s",
        job["id"],
        (error or "completed") if accepted else "claim_lost",
    )


class Queue:
    def __init__(self, connection, connection_error, worker):
        self.connection = connection
        self.connection_error = connection_error
        self.worker = worker

    async def scalar(self, statement, args):
        cursor = await self.connection.execute(statement, args)
        return (await cursor.fetchone())[0]

    async def evidence(self, job):
        return await self.scalar(
            "SELECT public.verification_claim_evidence(%s,%s)",
            (job["id"], job["claim_token"]),
        )

    async def settle(self, job, result, snapshot, error):
        from psycopg.types.json import Jsonb

        return await self.scalar(
            "SELECT public.settle_verification_job_owned(%s,%s,%s,%s,%s,%s)",
            (
                self.worker,
                job["id"],
                job["claim_token"],
                Jsonb(result.model_dump(mode="json")) if result else None,
                Jsonb(snapshot.model_dump(mode="json")) if snapshot else None,
                error,
            ),
        )


async def record_heartbeats(connect, worker, active, stop, interval, connection_error):
    async def send(status, job=None):
        try:
            async with await connect() as connection:
                await connection.execute(
                    "SELECT public.verification_heartbeat(%s,%s,%s)",
                    (worker, status, job),
                )
        except connection_error:
            log.warning("Verification heartbeat could not be recorded.")

    while not stop.is_set():
        job = active[0]
        await send("busy" if job else "idle", job)
        try:
            await asyncio.wait_for(stop.wait(), interval)
        except TimeoutError:
            pass
    await send("stopping")


async def run_once(dsn, settings):
    """Claim at most one durable job within a serverless request's lifetime."""
    import psycopg

    async def connect():
        return await psycopg.AsyncConnection.connect(
            dsn, autocommit=True, connect_timeout=5,
            options="-c statement_timeout=10000 -c lock_timeout=5000",
        )

    worker = uuid4()
    stop = asyncio.Event()
    active = [None]
    heartbeat = asyncio.create_task(record_heartbeats(
        connect, worker, active, stop, settings.verification_heartbeat_seconds,
        psycopg.Error,
    ))
    try:
        async with await connect() as connection:
            queue = Queue(connection, psycopg.Error, worker)
            job = await queue.scalar(
                "SELECT public.claim_verification_job(%s)", (worker,),
            )
            if not job:
                return {"processed": False, "job_id": None}
            active[0] = job["id"]
            await process_job(queue, job, settings.verification_timeout_seconds)
            return {"processed": True, "job_id": str(job["id"])}
    finally:
        stop.set()
        await heartbeat


async def run(dsn, settings):
    import psycopg

    async def connect():
        return await psycopg.AsyncConnection.connect(
            dsn,
            autocommit=True,
            connect_timeout=5,
            options="-c statement_timeout=10000 -c lock_timeout=5000",
        )

    stop = asyncio.Event()
    heartbeat_stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for signum in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(signum, stop.set)
    worker = uuid4()
    active = [None]
    heartbeat = asyncio.create_task(
        record_heartbeats(
            connect,
            worker,
            active,
            heartbeat_stop,
            settings.verification_heartbeat_seconds,
            psycopg.Error,
        )
    )
    try:
        while not stop.is_set():
            try:
                async with await connect() as connection:
                    queue = Queue(connection, psycopg.Error, worker)
                    while not stop.is_set():
                        job = await queue.scalar(
                            "SELECT public.claim_verification_job(%s)", (worker,)
                        )
                        if not job:
                            await wait(stop)
                            continue
                        active[0] = job["id"]
                        try:
                            await process_job(
                                queue, job, settings.verification_timeout_seconds
                            )
                        finally:
                            active[0] = None
            except psycopg.Error:
                log.warning(
                    "Verification database operation failed; lease recovery will retry abandoned work."
                )
                await wait(stop)
    finally:
        heartbeat_stop.set()
        await heartbeat


async def wait(stop):
    try:
        await asyncio.wait_for(stop.wait(), 5)
    except TimeoutError:
        pass


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    settings = get_settings()
    if not settings.verification_worker_enabled:
        raise SystemExit("Verification worker is disabled.")
    worker_dsn = settings.verification_worker_dsn.get_secret_value()
    if not worker_dsn:
        raise SystemExit("Set VERIFICATION_WORKER_DSN for the scoped worker login.")
    asyncio.run(run(worker_dsn, settings))
