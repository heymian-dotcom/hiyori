"""Explicit server-side switches. Off and mock never need provider configuration."""

import os
import re
from dataclasses import dataclass, field
from typing import Literal
from urllib.parse import urlsplit

from .contracts import Problem


def build() -> str:
    """Fingerprint of the source files in this image. Empty outside a released container."""
    value = os.getenv("HIYORI_BUILD", "")
    return value if re.fullmatch(r"[0-9a-f]{12}", value) else ""


def database_settings() -> tuple[str, str]:
    project = os.getenv("COACH_PROJECT", "")
    database = os.getenv("COACH_DATABASE", "")
    if (
        not re.fullmatch(r"[a-z][a-z0-9-]{4,28}[a-z0-9]", project)
        or not re.fullmatch(r"hiyori-coach(?:-[a-z0-9-]{1,48})?", database)
        or os.getenv("FIRESTORE_EMULATOR_HOST")
        or os.getenv("GOOGLE_SDK_PYTHON_LOGGING_SCOPE")
    ):
        raise ValueError("Dedicated learning database settings required")
    return project, database


@dataclass(frozen=True)
class Limits:
    daily: int = 20
    total_daily: int = 40
    per_minute: int = 4
    total_per_minute: int = 10
    logins_per_minute: int = 12
    session_seconds: int = 1800
    unlimited: bool = False
    # Estimated US dollars for the whole team, all AI features together.
    budget_usd: int = 200


@dataclass(frozen=True)
class Settings:
    mode: Literal["off", "mock", "members", "live"] = "off"
    origin: str = ""
    limits: Limits = field(default_factory=Limits)
    model: str = ""
    api_key: str = field(default="", repr=False)
    openai_project: str = ""
    project: str = ""
    database: str = ""
    timeout: float = 18.0
    speech_model: str = "gpt-realtime-2.1-mini"
    listen_model: str = "gpt-transcribe"
    price: tuple | None = None

    @classmethod
    def from_env(cls) -> "Settings":
        env = os.environ
        mode = env.get("COACH_MODE", "off")
        if mode == "mock":
            if env.get("K_SERVICE") or env.get("COACH_CONTAINER") == "1":
                raise RuntimeError("Use the local launcher for demo mode")
            origin = env.get("COACH_MOCK_ORIGIN", "http://127.0.0.1:5173")
            if not re.fullmatch(r"http://(127\.0\.0\.1|localhost):[0-9]{1,5}", origin):
                raise RuntimeError("Mock must use a local origin")
            return cls(mode="mock", origin=origin)
        if mode == "off" or (mode != "members" and env.get("COACH_ENABLE_LIVE") != "yes"):
            return cls()
        if mode not in {"members", "live"}:
            raise RuntimeError("Invalid coach mode")
        try:
            origin = env["COACH_ORIGIN"]
            parts = urlsplit(origin)
            if (
                parts.scheme != "https"
                or not parts.hostname
                or not re.fullmatch(r"https://[a-z0-9][a-z0-9.-]+(:[0-9]{1,5})?", origin)
                or parts.port == 0
            ):
                raise ValueError
            project, database = database_settings()
            if mode == "members":
                return cls("members", origin, project=project, database=database)
            key = env["OPENAI_API_KEY"]
            model = env["OPENAI_MODEL"]
            openai_project = env.get("OPENAI_PROJECT_ID", "")
            if (
                not key.isascii()
                or len(key) < 20
                or not key.isprintable()
                or " " in key
                or not re.fullmatch(r"[a-zA-Z0-9._:-]{1,128}", model)
                or (openai_project and not re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", openai_project))
                or any(
                    env.get(name)
                    for name in (
                        "OPENAI_BASE_URL",
                        "OPENAI_LOG",
                        "OPENAI_CUSTOM_HEADERS",
                        "OPENAI_ADMIN_KEY",
                    )
                )
            ):
                raise ValueError
            policy = env.get("COACH_QUOTA", "limited")
            if policy not in {"limited", "unlimited"}:
                raise ValueError
            limits = Limits(
                daily=int(env.get("COACH_DAILY", 20)),
                total_daily=int(env.get("COACH_TOTAL_DAILY", 40)),
                per_minute=int(env.get("COACH_PER_MINUTE", 4)),
                total_per_minute=int(env.get("COACH_TOTAL_PER_MINUTE", 10)),
                logins_per_minute=int(env.get("COACH_LOGINS_PER_MINUTE", 12)),
                session_seconds=int(env.get("COACH_SESSION_SECONDS", 1800)),
                unlimited=policy == "unlimited",
                budget_usd=int(env.get("COACH_BUDGET_USD", 200)),
            )
            audio = {
                key: env.get(name, default)
                for key, name, default in (
                    ("speech_model", "OPENAI_SPEECH_MODEL", cls.speech_model),
                    ("listen_model", "OPENAI_LISTEN_MODEL", cls.listen_model),
                )
            }
            if not all(re.fullmatch(r"[a-zA-Z0-9._:-]{1,128}", name) for name in audio.values()):
                raise ValueError
            # A setting left over from the speech endpoint, which is closing.
            if "tts" in audio["speech_model"]:
                audio["speech_model"] = cls.speech_model
            # Dollars per million tokens as "input/cached/output" for a model
            # that is newer than the built-in price list.
            price = tuple(float(v) for v in env["COACH_PRICE"].split("/")) if env.get("COACH_PRICE") else None
            if price and (len(price) != 3 or not all(0 < v < 1000 for v in price)):
                raise ValueError
            if (
                not all(1 <= v <= 10000 for k, v in vars(limits).items() if k != "unlimited")
                or not 60 <= limits.session_seconds <= 3600
            ):
                raise ValueError
            return cls(
                "live", origin, limits, model, key, openai_project, project, database, price=price, **audio
            )
        except (KeyError, ValueError):
            raise RuntimeError("Live coach configuration is incomplete or unsafe") from None

    def require_enabled(self):
        if self.mode == "off":
            raise Problem(503, "disabled")
