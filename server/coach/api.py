"""Learning service. No course progress, recordings or phone service access."""

import asyncio
import re
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from starlette.exceptions import HTTPException
from starlette.requests import ClientDisconnect

from .contracts import Feedback, Login, Problem, Submission, decode
from .ledger import Ledger, MemoryStore, new_secret
from .settings import Settings

NO_STORE = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}
MAX_BYTES = 8192


async def body(request: Request) -> dict:
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        raise Problem(422, "invalid_request")
    raw = bytearray()
    try:
        async for part in request.stream():
            if len(raw) + len(part) > MAX_BYTES:
                raise Problem(422, "invalid_request")
            raw.extend(part)
        return decode(raw.decode("utf-8"))
    except (ValueError, RecursionError, ClientDisconnect):
        raise Problem(422, "invalid_request") from None


def bearer(request: Request) -> str:
    values = request.headers.getlist("authorization")
    if len(values) != 1 or not re.fullmatch(r"Bearer [A-Za-z0-9_-]{43}", values[0]):
        raise Problem(401, "session_expired")
    return values[0][7:]


def reply(data, status=200):
    return JSONResponse(data, status_code=status, headers=NO_STORE)


def error(problem, remaining=None):
    data = {"code": problem.code}
    if remaining is not None:
        data["remaining_today"] = remaining
    return reply(data, problem.status)


def create_app(config: Settings | None = None, *, ledger=None, provider=None):
    config = config or Settings.from_env()
    if config.mode == "mock":
        ledger = ledger or Ledger(MemoryStore(), config.limits)
    elif config.mode == "live" and ledger is None and provider is None:
        from .firestore import Firestore
        from .provider import OpenAIProvider

        ledger = Ledger(Firestore.from_config(config), config.limits)
        provider = OpenAIProvider(config)

    @asynccontextmanager
    async def lifespan(app):
        yield
        if provider is not None:
            await provider.close()

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
    app.router.redirect_slashes = False

    @app.middleware("http")
    async def private_errors(request, call_next):
        # Keep unexpected failures out of the ASGI exception logger as well as
        # the response. Known, safe problems are handled by FastAPI below.
        try:
            return await call_next(request)
        except Exception:
            return error(Problem(503, "unavailable"))

    if config.mode != "off":
        app.add_middleware(
            CORSMiddleware,
            allow_origins=[config.origin],
            allow_methods=["GET", "POST"],
            allow_headers=["Authorization", "Content-Type"]
            + (["X-Hiyori-Demo"] if config.mode == "mock" else []),
            max_age=600,
        )

    @app.exception_handler(Problem)
    async def known_error(request, exc):
        return error(exc)

    @app.exception_handler(HTTPException)
    async def http_error(request, exc):
        return error(Problem(exc.status_code, "bad_route"))

    def guard(request):
        config.require_enabled()
        if request.headers.getlist("origin") != [config.origin]:
            raise Problem(403, "origin_denied")
        if request.url.query:
            raise Problem(422, "invalid_request")
        if config.mode == "live":
            if request.url.scheme != "https":
                raise Problem(403, "https_required")
            if "x-hiyori-demo" in request.headers:
                raise Problem(422, "invalid_request")
        if ledger is None or (config.mode == "live" and provider is None):
            raise Problem(503, "unavailable")

    async def db(action, *args):
        try:
            return await asyncio.to_thread(action, *args)
        except Problem:
            raise
        except Exception:
            raise Problem(503, "unavailable") from None

    @app.get("/healthz")
    async def health():
        return reply({"status": "ok", "mode": config.mode})

    if config.mode == "mock":

        @app.post("/v1/demo")
        async def demo(request: Request):
            guard(request)
            await db(ledger.login_attempt)
            if await body(request):
                raise Problem(422, "invalid_request")
            code = new_secret()
            await db(ledger.register, code)
            return reply(await db(ledger.login, code))
    else:

        @app.post("/v1/login")
        async def login(request: Request):
            guard(request)
            await db(ledger.login_attempt)
            try:
                data = Login.model_validate(await body(request))
            except ValueError:
                raise Problem(401, "invalid_code") from None
            return reply(await db(ledger.login, data.code))

    @app.post("/v1/logout")
    async def logout(request: Request):
        guard(request)
        await db(ledger.logout, bearer(request))
        return Response(status_code=204, headers=NO_STORE)

    @app.get("/v1/session")
    async def session(request: Request):
        guard(request)
        return reply({"remaining_today": await db(ledger.balance, bearer(request))})

    @app.post("/v1/coach")
    async def coach(request: Request):
        guard(request)
        token = bearer(request)
        try:
            task = Submission.model_validate(await body(request))
        except ValueError:
            raise Problem(422, "invalid_request") from None
        _ = task.exercise  # validate version and ID before reserving any quota
        service = provider
        if config.mode == "mock":
            from .demo import Demo

            service = Demo(request.headers.get("x-hiyori-demo", "normal"))
        prepared = service.prepare(task)
        key, remaining = await db(ledger.reserve, token, task.request_id)
        usage = {}
        status = "cancelled"
        start = time.monotonic()
        try:
            async with asyncio.timeout(config.timeout):
                text = await service.generate(prepared, usage)
            result = Feedback.verified(text, task)
            status = "ok"
            return reply(
                {"request_id": task.request_id, "remaining_today": remaining, "feedback": result.model_dump()}
            )
        except TimeoutError:
            status = "timeout"
            return error(Problem(504, status), remaining)
        except Problem as exc:
            status = exc.code
            return error(exc, remaining)
        except Exception:
            status = "provider_error"
            return error(Problem(502, status), remaining)
        finally:
            elapsed = round(1000 * (time.monotonic() - start))
            # Even if recording the outcome fails, the original reservation stays consumed.
            await db(ledger.finish, key, status, elapsed, usage)

    return app
