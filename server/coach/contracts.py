"""Only the five learner-supplied fields cross the coaching boundary."""

import hashlib
import json
import re
from pathlib import Path
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator


class Problem(Exception):
    """Never put a request, credentials, validation details or provider text in an HTTP error."""

    def __init__(self, status: int, code: str):
        super().__init__(code)
        self.status = status
        self.code = code


def _unique(pairs: list) -> dict:
    result = dict(pairs)
    if len(pairs) != len(result):
        raise ValueError("duplicate field")
    return result


def decode(text: str | bytes) -> dict:
    data = json.loads(text, object_pairs_hook=_unique)
    if not isinstance(data, dict):
        raise ValueError("expected object")
    return data


def _catalog():
    data = decode(Path(__file__).with_name("catalog.json").read_text(encoding="utf-8"))
    encoded = json.dumps(data["exercises"], ensure_ascii=False, separators=(",", ":")).encode()
    if data["version"] != "v2-" + hashlib.sha256(encoded).hexdigest()[:20]:
        raise RuntimeError("Regenerate the coach catalog")
    return data["version"], data["exercises"]


VERSION, EXERCISES = _catalog()


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, hide_input_in_errors=True)


class Login(Strict):
    code: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$", repr=False)


def visible(s: str) -> str:
    # Disallow hidden direction overrides, control characters and isolated surrogates.
    if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\ud800-\udfff]", s):
        raise ValueError("invalid character")
    if not re.sub(r"[\s\u200b-\u200f\u2060\ufeff]", "", s):
        raise ValueError("empty text")
    return s


class Submission(Strict):
    exercise_id: str = Field(min_length=1, max_length=64, pattern=r"^[a-z0-9-]+$")
    catalog_version: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")
    level: Literal["N5", "N4", "N3", "N2", "N1"]
    answer_ja: str = Field(min_length=1, max_length=400, repr=False)
    request_id: str = Field(pattern=r"^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")

    _answer = field_validator("answer_ja")(visible)

    @property
    def exercise(self) -> dict:
        if self.catalog_version != VERSION:
            raise Problem(409, "catalog_changed")
        if self.exercise_id not in EXERCISES:
            raise Problem(422, "unknown_exercise")
        return EXERCISES[self.exercise_id]


class Check(Strict):
    goal_id: str = Field(min_length=1, max_length=8)
    state: Literal["met", "partial", "missing", "conflict", "unclear"]
    quote: str = Field(max_length=120, repr=False)


class Feedback(Strict):
    checks: list[Check] = Field(min_length=1, max_length=2)
    good_ja: str = Field(min_length=1, max_length=100)
    focus_ja: str = Field(min_length=1, max_length=140)
    rewrite_ja: str = Field(min_length=1, max_length=240)
    why_yue: str = Field(min_length=1, max_length=170)
    retry_ja: str = Field(min_length=1, max_length=100)

    _text = field_validator("good_ja", "focus_ja", "rewrite_ja", "why_yue", "retry_ja")(visible)

    @classmethod
    def schema_for(cls, task: Submission) -> dict:
        schema = cls.model_json_schema()
        goals = list(task.exercise["goals"])
        schema["properties"]["checks"].update(minItems=len(goals), maxItems=len(goals))
        schema["$defs"]["Check"]["properties"]["goal_id"] = {"type": "string", "enum": goals}
        return schema

    @classmethod
    def verified(cls, text: str, task: Submission) -> Self:
        try:
            data = cls.model_validate(decode(text))
            found = {item.goal_id: item for item in data.checks}
            goals = task.exercise["goals"]
            if len(data.checks) != len(goals) or found.keys() != goals.keys():
                raise ValueError("wrong goals")
            for item in data.checks:
                if item.quote and (item.state == "missing" or visible(item.quote) not in task.answer_ja):
                    raise ValueError("invalid evidence")
            data.checks = [found[key] for key in goals]
            return data
        except (ValueError, TypeError, RecursionError, ValidationError):
            raise Problem(502, "invalid_feedback") from None
