"""Built React UI → FastAPI → official SDK. Replace only transport and durable storage."""

import json
import os
import secrets
import sys
from unittest.mock import patch

import httpx
from accounts import create, exit_profile, register, sign_in
from anyio.from_thread import start_blocking_portal
from playwright.sync_api import expect
from support import (
    LIVE,
    ROOT,
    STATIC,
    STUB,
    UPSTREAM,
    btn,
    go,
    listen,
    open_panel,
    page_for,
    reply,
    serve,
    state,
)

sys.path.insert(0, str(ROOT / "server"))

from coach.api import create_app  # noqa: E402
from coach.contracts import Submission  # noqa: E402
from coach.demo import fixture  # noqa: E402
from coach.ledger import Ledger, MemoryStore, new_secret  # noqa: E402
from coach.members import Members  # noqa: E402
from coach.provider import OpenAIProvider  # noqa: E402
from coach.settings import Limits, Settings  # noqa: E402


async def no_external_requests(*args, **kwargs):
    raise AssertionError("Unexpected network transport")


def roundtrip(browser, *, unlimited=False):
    def check_balance(page, remaining):
        label = "添削回数の制限なし" if unlimited else f"あと{remaining}回"
        expect(page.locator(".coachAccount")).to_contain_text(label)
        if unlimited:
            expect(page.locator(".coachBalance")).to_have_count(0)

    config = Settings(
        mode="live",
        limits=Limits(daily=3, total_daily=3, unlimited=unlimited),
        origin="https://pages.invalid",
        model="intercepted-structured",
        api_key=new_secret(),
        openai_project="proj_synthetic",
    )
    ledger = Ledger(MemoryStore(), config.limits)
    code = secrets.token_urlsafe(18)
    password = new_secret()
    Members(ledger).invite(code)
    submitted = []
    calls = []

    async def intercept(request):
        assert str(request.url) == "https://api.openai.com/v1/responses"
        payload = json.loads(request.content)
        task = submitted[-1]
        context = json.loads(payload["instructions"].split("今題資料\n")[-1])
        assert context == {"level": task.level, **task.exercise}
        assert json.loads(payload["input"][0]["content"]) == {"answer_ja": task.answer_ja}
        assert payload["store"] is False and payload["text"]["format"]["strict"] is True
        calls.append(task.exercise_id)
        result = {
            "id": "resp_mock",
            "object": "response",
            "created_at": 1,
            "model": config.model,
            "status": "completed",
            "output": [
                {
                    "id": "msg_mock",
                    "type": "message",
                    "role": "assistant",
                    "status": "completed",
                    "content": [
                        {
                            "type": "output_text",
                            "text": json.dumps(fixture(task)),
                            "annotations": [],
                        }
                    ],
                }
            ],
        }
        return httpx.Response(200, json=result)

    with (
        patch.dict(os.environ, UPSTREAM, clear=True),
        patch.object(httpx.AsyncHTTPTransport, "handle_async_request", no_external_requests),
        start_blocking_portal() as loop,
        page_for(browser) as p,
    ):
        provider = OpenAIProvider(config, transport=httpx.MockTransport(intercept))
        app = create_app(config, ledger=ledger, provider=provider)
        client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app))
        operations = []

        def route(r):
            req = r.request
            if req.url.startswith(STATIC):
                return serve(r, LIVE)
            if not req.url.startswith(STUB + "/v1/"):
                return r.abort()
            op = req.url.split("/")[-1]
            if req.method != "OPTIONS":
                operations.append(op)
                if op == "coach":
                    submitted.append(Submission.model_validate(req.post_data_json))
            # Feed the browser's actual headers and bytes into the ASGI app.
            incoming = client.build_request(
                req.method,
                req.url,
                headers=req.all_headers(),
                content=req.post_data_buffer,
            )
            response = loop.call(client.send, incoming)
            assert response.headers["access-control-allow-origin"] == config.origin
            return r.fulfill(
                status=response.status_code,
                body=response.content,
                headers=dict(response.headers),
            )

        try:
            p.route("**/*", route)
            go(p, "play", STATIC)
            create(p, "Pilot001", password, invite=code)
            register(p)
            go(p, "call/aoki", STATIC)
            listen(p)
            btn(p, "答えてからお手本を見る").click()
            with p.expect_response(
                lambda r: r.request.method == "PUT" and r.url.endswith("/progress")
            ) as update:
                btn(p, "言えた").click()
            assert update.value.status == 200
            listen(p)
            original = [doc for key, doc in ledger.store.docs.items() if key.startswith("progress/")]
            assert len(original) == 1 and json.loads(original[0]["data"])["callProgress"] == {"aoki": [True]}
            open_panel(p)
            check_balance(p, 3)
            # A beginner record asks once which format the service can store.
            assert operations == ["register", "capabilities", "progress", "progress"] and not calls
            reply(p, "日本時間の午後四時までにお願いします。", ["conflict"])
            expect(p.locator(".coachRewrite")).to_contain_text("午後5時")
            check_balance(p, 2)
            go(p, "call/two", STATIC)
            listen(p)
            open_panel(p)
            reply(p, "不正が再発しました。", ["conflict"])
            expect(p.locator(".coachFocus")).to_contain_text("未承認")
            check_balance(p, 1)
            go(p, "courses/bridge/49", STATIC)
            open_panel(p)
            reply(p, "本日中に概要をお送りします。", ["met", "missing"])
            check_balance(p, 0)
            btn(p, "もう一度").click()
            p.locator(".coach textarea").fill("もう一文")
            p.locator(".coachConfirm input").check()
            if unlimited:
                expect(btn(p, "AIに添削を頼む")).to_be_enabled()
                expect(p.locator(".coachConfirm")).not_to_contain_text("1回分")
            else:
                expect(btn(p, "AIに添削を頼む")).to_be_disabled()
            with p.expect_response(lambda r: r.request.method == "POST" and r.url.endswith("/logout")) as out:
                exit_profile(p)
            assert out.value.status == 204
            assert operations == [
                "register",
                "capabilities",
                "progress",
                "progress",
                "coach",
                "coach",
                "coach",
                "logout",
            ]
            assert calls == ["phone-aoki-1", "phone-two-0", "bridge-49"]
            assert len({s.request_id for s in submitted}) == 3
            assert [v for k, v in ledger.store.docs.items() if k.startswith("progress/")] == original
            assert not state(p) and not p.evaluate("localStorage.length+sessionStorage.length")
            sign_in(p, "Pilot001", password)
            go(p, "call/aoki", STATIC)
            listen(p)
            open_panel(p)
            check_balance(p, 0)
            expect(p.locator(".coach")).to_have_attribute("data-exercise", "phone-aoki-1")
            go(p, "home", STATIC)
            with p.expect_response(lambda r: r.request.method == "POST" and r.url.endswith("/logout")):
                exit_profile(p)
            assert not any(k.startswith("sessions/") for k in ledger.store.docs)
        finally:
            loop.call(client.aclose)
            loop.call(provider.close)
