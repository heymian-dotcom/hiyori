"""Learning service with separate authenticated progress and opt-in coaching."""

import asyncio
import base64
import binascii
import re
import secrets
import time
from contextlib import asynccontextmanager, nullcontext

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from starlette.exceptions import HTTPException
from starlette.requests import ClientDisconnect

from . import studio
from .contracts import Feedback, Login, Problem, Submission, decode
from .ledger import Ledger, MemoryStore, new_secret
from .members import Credentials, GroupStatus, Join, Members
from .progress import VERSION as PROGRESS_VERSION
from .progress import Save
from .settings import Settings, build

NO_STORE = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}
MAX_BYTES = 8192
# A photo or half a minute of speech, already shrunk by the browser.
MAX_MEDIA_BYTES = 3 * 1024 * 1024


async def body(request: Request, limit=MAX_BYTES) -> dict:
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        raise Problem(422, "invalid_request")
    raw = bytearray()
    try:
        async for part in request.stream():
            if len(raw) + len(part) > limit:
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


def create_app(config: Settings | None = None, *, ledger=None, provider=None, legacy_codes=False):
    config = config or Settings.from_env()
    if config.mode == "mock":
        ledger = ledger or Ledger(MemoryStore(), config.limits, everyone=True)
    elif config.mode in ("live", "members") and ledger is None and provider is None:
        from .firestore import Firestore

        ledger = Ledger(Firestore.from_config(config), config.limits)
        if config.mode == "live":
            from .provider import OpenAIProvider

            provider = OpenAIProvider(config)
    members = Members(ledger, coaching=config.mode != "members") if ledger else None
    turns = {}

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
            allow_methods=["GET", "POST", "PUT"],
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
        if config.mode in ("live", "members"):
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

    @app.get("/v1/capabilities")
    async def capabilities(request: Request):
        """Public feature state only. Never send a model request to test the switch."""
        guard(request)
        policy = "disabled"
        if config.mode == "live" and await db(ledger.corrections_enabled):
            policy = "unlimited" if config.limits.unlimited else "limited"
        # Preserve the public response body used by older team setup tools.
        result = reply({"corrections": policy})
        result.headers["X-Hiyori-Progress"] = PROGRESS_VERSION
        result.headers["X-Hiyori-Studio"] = studio.VERSION
        result.headers["X-Hiyori-Build"] = build()
        result.headers["Access-Control-Expose-Headers"] = "X-Hiyori-Progress, X-Hiyori-Studio, X-Hiyori-Build"
        return result

    @app.get("/healthz")
    async def health():
        return reply({"status": "ok", "mode": config.mode})

    if config.mode == "mock":

        @app.post("/v1/demo-invite")
        async def demo_invitation(request: Request):
            guard(request)
            if await body(request):
                raise Problem(422, "invalid_request")
            code = secrets.token_urlsafe(18)
            await db(members.invite, code)
            return reply({"invite": code})

        @app.post("/v1/demo")
        async def demo(request: Request):
            guard(request)
            await db(ledger.login_attempt)
            if await body(request):
                raise Problem(422, "invalid_request")
            code = new_secret()
            await db(ledger.register, code)
            return reply(await db(ledger.login, code))
    elif config.mode == "off" or legacy_codes:

        @app.post("/v1/login")
        async def login(request: Request):
            guard(request)
            await db(ledger.login_attempt)
            try:
                data = Login.model_validate(await body(request))
            except ValueError:
                raise Problem(401, "invalid_code") from None
            return reply(await db(ledger.login, data.code))

    @app.post("/v1/groups/status")
    async def group_status(request: Request):
        guard(request)
        try:
            query = GroupStatus.model_validate(await body(request, 128))
        except ValueError:
            raise Problem(422, "invalid_request") from None
        return reply(await db(members.group_status, query))

    async def identify(request, registering, *, group=False):
        guard(request)
        await db(ledger.login_attempt)
        try:
            data = (Join if registering else Credentials).model_validate(await body(request))
        except ValueError:
            raise Problem(422, "invalid_registration" if registering else "invalid_credentials") from None
        action = members.join_group if group else members.join if registering else members.login
        session = await db(action, data)
        # Older cached pages accepted integers only. They must still be able
        # to redeem an invitation, log in and save without losing access.
        if session["remaining_today"] == "unlimited" and request.headers.get("accept") == "*/*":
            session.update(remaining_today=0, coach_enabled=False)
        return reply(session)

    @app.post("/v1/members/register")
    async def register_member(request: Request):
        return await identify(request, True)

    @app.post("/v1/groups/register")
    async def register_group_member(request: Request):
        return await identify(request, True, group=True)

    @app.post("/v1/members/login")
    async def login_member(request: Request):
        return await identify(request, False)

    @app.get("/v1/progress")
    async def read_progress(request: Request):
        guard(request)
        return reply(await db(members.read, bearer(request)))

    @app.put("/v1/progress")
    async def save_progress(request: Request):
        guard(request)
        token = bearer(request)
        try:
            change = Save.model_validate(await body(request, 512 * 1024))
        except ValueError:
            raise Problem(422, "invalid_progress") from None
        return reply(await db(members.save, token, change))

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
        if config.mode == "members":
            raise Problem(503, "disabled")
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

        async def work(usage, remaining):
            text = await service.generate(prepared, usage)
            result = Feedback.verified(text, task)
            return reply(
                {"request_id": task.request_id, "remaining_today": remaining, "feedback": result.model_dump()}
            )

        return await metered(token, task.request_id, "coach", config.timeout, work)

    async def metered(token, request_id, feature, seconds, work):
        """Reserve once, record the outcome always, and say what it cost."""
        key, remaining, person = await db(ledger.reserve, token, request_id, feature)
        usage = {}
        spent = None
        status = "cancelled"
        start = time.monotonic()
        try:
            async with asyncio.timeout(seconds):
                result = await work(usage, remaining)
            status = "ok"
        except TimeoutError:
            status = "timeout"
            result = error(Problem(504, status), remaining)
        except Problem as exc:
            status = exc.code
            result = error(exc, remaining)
        except Exception:
            status = "provider_error"
            result = error(Problem(502, status), remaining)
        finally:
            elapsed = round(1000 * (time.monotonic() - start))
            # The reservation stays consumed either way. A learner never loses a
            # finished answer because its bookkeeping failed. Recording twice is
            # harmless: only the first attempt that commits counts. A reply and its
            # voice can end together and add to the same account, so they take turns
            # here instead of competing in the database.
            for pause in (0.1, 0.5, None):
                try:
                    async with turns.setdefault(person, asyncio.Lock()) if person else nullcontext():
                        spent = await db(ledger.finish, key, status, elapsed, usage, person)
                    break
                except Problem:
                    if pause is None:
                        ledger.unrecorded(usage.get("cost", 0))
                    else:
                        await asyncio.sleep(pause)
        # This answer, then today, this month and in all, in millionths of a US
        # dollar. A header, because speech has no JSON and older pages check
        # every field. The sums are missing when the database could not be reached.
        amounts = [usage.get("cost", 0), *(spent[k] for k in ("today", "month", "total") if spent)]
        result.headers["X-Hiyori-Spend"] = ",".join(map(str, amounts))
        result.headers["Access-Control-Expose-Headers"] = "X-Hiyori-Spend"
        return result

    async def studio_call(request):
        """Check the session before reading a large body from anyone."""
        guard(request)
        if config.mode == "members":
            raise Problem(503, "disabled")
        token = bearer(request)
        await db(ledger.balance, token)
        raw = await body(request, MAX_MEDIA_BYTES)
        if config.mode == "mock":
            from .studio_demo import StudioDemo

            return token, raw, StudioDemo(request.headers.get("x-hiyori-demo", "normal"))
        return token, raw, provider

    async def second_look(service, kind, made, usage, seconds):
        """Someone without the key solves every question that was just written."""
        paper, key = studio.exam(kind, made)
        prepare = getattr(service, "prepare_check", None)
        if not key or not prepare or seconds < 4:
            return made
        extra = {}
        try:
            async with asyncio.timeout(seconds):
                text = await service.generate(prepare(paper, seconds), extra)
        except (Problem, TimeoutError):
            return made  # The learner should not lose a finished lesson over this.
        finally:
            for name, value in extra.items():
                usage[name] = usage.get(name, 0) + value
        return studio.without_doubt(kind, made, key, text)

    def validated(model, raw):
        try:
            return model.model_validate(raw)
        except ValueError:
            raise Problem(422, "invalid_request") from None

    @app.get("/v1/ai/status")
    async def studio_status(request: Request):
        guard(request)
        if config.mode == "members":
            raise Problem(503, "disabled")
        remaining = await db(ledger.balance, bearer(request))
        return reply({"remaining_today": remaining, "budget": await db(ledger.budget)})

    @app.get("/v1/spend")
    async def spending(request: Request):
        guard(request)
        return reply(await db(members.spending, bearer(request)))

    @app.get("/v1/spend/team")
    async def team_spending(request: Request):
        guard(request)
        return reply(await db(members.team_spending, bearer(request)))

    @app.post("/v1/ai")
    async def ai(request: Request):
        token, raw, service = await studio_call(request)
        task, data = studio.StudioRequest.read(raw)
        ruled = studio.settled(task.level, data)
        if ruled is not None:
            remaining = await db(ledger.balance, token)
            return reply({"request_id": task.request_id, "remaining_today": remaining, "result": ruled})
        prepared = service.prepare_studio(task, data)

        async def work(usage, remaining):
            start = time.monotonic()
            text = await service.generate(prepared, usage)
            result = studio.verified(task, data, text)
            left = task.spec.seconds - (time.monotonic() - start)
            result = await second_look(service, task.kind, result, usage, min(left, 12))
            return reply({"request_id": task.request_id, "remaining_today": remaining, "result": result})

        return await metered(token, task.request_id, task.kind, task.spec.seconds + 1, work)

    @app.post("/v1/speech")
    async def speech(request: Request):
        token, raw, service = await studio_call(request)
        task = validated(studio.Speech, raw)

        async def work(usage, remaining):
            audio = await service.speak(task, usage)
            return Response(audio, media_type=service.audio_type, headers=NO_STORE)

        return await metered(token, task.request_id, "speech", 26, work)

    @app.post("/v1/transcribe")
    async def transcribe(request: Request):
        token, raw, service = await studio_call(request)
        task = validated(studio.Clip, raw)
        try:
            audio = base64.b64decode(task.audio, validate=True)
        except (binascii.Error, ValueError):
            raise Problem(422, "invalid_request") from None

        async def work(usage, remaining):
            text = await service.listen(audio, task.type, usage)
            return reply({"request_id": task.request_id, "remaining_today": remaining, "text": text})

        return await metered(token, task.request_id, "transcribe", 23, work)

    return app
