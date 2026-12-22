"""A local stand-in for OpenAI's Realtime API. It accepts only what the SDK's own types describe."""

import asyncio
import base64
import json
import struct
from urllib.parse import parse_qs, urlsplit

from openai.types.realtime import ResponseCreateEvent
from pydantic import BaseModel
from websockets.asyncio.server import serve

RATE = 24_000


def strict(data: dict) -> ResponseCreateEvent:
    """Validate like the service: known fields only, all the way down."""
    event = ResponseCreateEvent.model_validate(data)

    def walk(value, path):
        if isinstance(value, BaseModel):
            assert not value.model_extra, f"Unknown field at {path}: {list(value.model_extra)}"
            for name in type(value).model_fields:
                walk(getattr(value, name), f"{path}.{name}")
        elif isinstance(value, list):
            for i, item in enumerate(value):
                walk(item, f"{path}[{i}]")

    walk(event, "event")
    return event


def sound(seconds: float, level=1000) -> bytes:
    return struct.pack("<h", level) * int(seconds * RATE)


class Realtime:
    """Each recording takes the next answer: None reads the text, a string says something else,
    a dict changes the closing status, and an int refuses the connection or the request.
    "after" in a dict is how many seconds the answer takes."""

    def __init__(self, *answers):
        self.answers = list(answers)
        self.requests, self.models, self.connections = [], [], 0

    def refuse(self, connection, request):
        self.connections += 1
        assert request.headers["Authorization"].startswith("Bearer ")
        parts = urlsplit(request.path)
        assert parts.path == "/v1/realtime"
        self.models += parse_qs(parts.query)["model"]
        if self.answers and self.answers[0] in (401, 403, 404, 429):
            return connection.respond(self.answers.pop(0), "refused")

    async def handler(self, socket):
        async def send(kind, **fields):
            await socket.send(json.dumps({"type": kind, "event_id": "event_1", **fields}))

        await send("session.created", session={"type": "realtime", "id": "sess_1", "model": self.models[-1]})
        async for message in socket:
            data = json.loads(message)
            assert data["type"] == "response.create"
            response = strict(data).response
            self.requests.append(data["response"])
            asked = json.loads(response.input[0].content[0].text)
            answer = self.answers.pop(0) if self.answers else None
            if answer == 500:
                await send("error", error={"type": "server_error", "message": "synthetic"})
                continue
            closing = dict(answer) if isinstance(answer, dict) else {}
            await asyncio.sleep(closing.pop("after", 0))
            said = answer if isinstance(answer, str) else asked["text"]
            audio = sound(closing.pop("seconds", len(said) / 6 + 0.3))
            where = {"response_id": "resp_1", "item_id": "item_1", "output_index": 0, "content_index": 0}
            await send("response.created", response={"id": "resp_1", "object": "realtime.response"})
            await send("response.output_audio_transcript.delta", delta=said, **where)
            for i in range(0, len(audio), 48_000):
                part = base64.b64encode(audio[i : i + 48_000]).decode()
                await send("response.output_audio.delta", delta=part, **where)
            if answer == "fault halfway":
                await send("error", error={"type": "server_error", "message": "synthetic"})
                continue
            await send("response.output_audio.done", **where)
            await send("response.output_audio_transcript.done", transcript=said, **where)
            await send("rate_limits.updated", rate_limits=[])
            await send(
                "response.done",
                response={
                    "id": "resp_1",
                    "object": "realtime.response",
                    "status": "completed",
                    "usage": {
                        "total_tokens": 700,
                        "input_tokens": 500,
                        "output_tokens": 200,
                        "input_token_details": {"text_tokens": 500, "audio_tokens": 0, "cached_tokens": 100},
                        "output_token_details": {"text_tokens": 50, "audio_tokens": 150},
                    },
                    **closing,
                },
            )

    async def __aenter__(self):
        self.server = await serve(self.handler, "127.0.0.1", 0, process_request=self.refuse)
        self.url = f"ws://127.0.0.1:{self.server.sockets[0].getsockname()[1]}/v1"
        return self

    async def __aexit__(self, *_):
        self.server.close()
        await self.server.wait_closed()
