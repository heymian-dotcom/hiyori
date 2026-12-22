"""Versioned game data only. No login fields, free text, recordings or AI history."""

import json
from datetime import date
from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import AfterValidator, Field, model_validator

from .contracts import Strict

MAP = json.loads(Path(__file__).with_suffix(".json").read_text(encoding="utf-8"))
TURNS = MAP["turns"]
# Sent to the game before it saves anything an older service would refuse.
VERSION = "3"


def exists(value, choices):
    if value not in choices:
        raise ValueError("Unknown course reference")
    return value


def calendar(value):
    if date.fromisoformat(value).isoformat() != value:
        raise ValueError("Expected ISO date")
    return value


Day = Annotated[str, Field(pattern=r"^\d{4}-\d{2}-\d{2}$"), AfterValidator(calendar)]
Turn = Annotated[str, AfterValidator(lambda key: exists(key, TURNS))]
Call = Annotated[str, AfterValidator(lambda key: exists(key, MAP["calls"]))]
Meeting = Annotated[str, AfterValidator(lambda key: exists(key, MAP["meetings"]))]
KanaSet = Annotated[str, AfterValidator(lambda key: exists(key, MAP["kana"]))]
Studio = Annotated[str, AfterValidator(lambda key: exists(key, MAP["studio"]))]
Lesson = Annotated[int, Field(ge=1, le=MAP["lessons"])]
LessonKey = Annotated[str, AfterValidator(lambda key: exists(key + "-0", TURNS)[:-2])]
Count = Annotated[int, Field(ge=0, le=1_000_000_000)]
Choice = Annotated[int, Field(ge=0, le=12)]
Stars = Annotated[int, Field(ge=0, le=3)]


Skill = Literal["listen", "reply", "speak", "flash", "order", "ending", "blank", "match"]
SIZED = ("ending", "order", "read", "usage", "blank", "match")


class SkillMemory(Strict):
    rank: int = Field(ge=0, le=4)
    due: Day


class Memory(SkillMemory):
    solved: bool = False


class Episode(Strict):
    stars: Stars
    gold: bool
    last: Day


class Phone(Strict):
    best: Stars
    day: Day


class StudioDay(Strict):
    day: Day
    count: int = Field(ge=1, le=1_000_000)


class Step(Strict):
    id: Turn
    mode: Literal["listen", "reply", "speak", "ending", "order", "read", "usage", "flash", "blank", "match"]
    order: list[Choice] = Field(min_length=1, max_length=12)

    @model_validator(mode="after")
    def check_order(self) -> Self:
        size = TURNS[self.id].get(self.mode) if self.mode in SIZED else 3
        if not size or sorted(self.order) != list(range(size)):
            raise ValueError("Invalid choice order")
        return self


class Round(Strict):
    kind: Literal[
        "lesson",
        "listen",
        "speak",
        "flash",
        "grammar",
        "read",
        "usage",
        "reply",
        "order",
        "ending",
        "blank",
        "match",
    ]
    lesson: Lesson | None
    hard: bool = False
    classroom: bool = False
    steps: list[Step] = Field(min_length=1, max_length=50)
    at: int = Field(ge=0)
    answers: list[bool] = Field(max_length=50)
    selected: Choice | None = None
    input: list[Choice] = Field(default_factory=list, max_length=12)
    misses: list[Choice] = Field(default_factory=list, max_length=12)
    assist: bool = False

    @model_validator(mode="after")
    def check_round(self) -> Self:
        if self.at >= len(self.steps) or self.at != len(self.answers):
            raise ValueError("Invalid round position")
        if (self.kind == "lesson") != bool(self.lesson):
            raise ValueError("Invalid lesson")
        if self.lesson and any(TURNS[s.id]["lesson"] != self.lesson for s in self.steps):
            raise ValueError("Wrong lesson")
        permitted = {
            "lesson": {"listen", "reply", "speak", "read", "order", "blank", "match"},
            "grammar": {"listen", "ending"},
        }.get(self.kind, {self.kind})
        if any(s.mode not in permitted for s in self.steps):
            raise ValueError("Wrong exercise mode")
        step = self.steps[self.at]
        if self.selected is not None and self.selected not in step.order:
            raise ValueError("Invalid choice")
        if not set(self.input + self.misses).issubset(step.order):
            raise ValueError("Invalid step")
        return self


class Progress(Strict):
    days: dict[Day, Count] = Field(max_length=5000)
    xp: Count
    level: Literal["N5", "N4", "N3", "N2", "N1"]
    done: list[Lesson] = Field(max_length=MAP["lessons"])
    saved: list[Turn] = Field(max_length=len(TURNS))
    memory: dict[Turn, Memory]
    skillMemory: dict[Turn, Annotated[dict[Skill, SkillMemory], Field(min_length=1)]] = Field(
        default_factory=dict, max_length=len(TURNS)
    )
    rewards: list[Day] = Field(max_length=5000)
    rounds: Count
    files: dict[LessonKey, Episode] = Field(default_factory=dict)
    calls: dict[Call, Phone] = Field(default_factory=dict)
    callProgress: dict[Call, Annotated[list[bool], Field(max_length=2)]] = Field(default_factory=dict)
    fileDays: list[Day] = Field(default_factory=list, max_length=5000)
    advancedDays: list[Day] = Field(default_factory=list, max_length=5000)
    readings: dict[LessonKey, Memory] = Field(default_factory=dict)
    usage: dict[Turn, Memory] = Field(default_factory=dict)
    marks: dict[Meeting, Stars] = Field(default_factory=dict)
    gold: list[Lesson] = Field(default_factory=list, max_length=MAP["lessons"])
    dailyCases: list[Day] = Field(default_factory=list, max_length=5000)
    proposals: dict[Meeting, Day] = Field(default_factory=dict)
    kana: dict[KanaSet, Stars] = Field(default_factory=dict)
    ai: dict[Studio, StudioDay] = Field(default_factory=dict)
    record: Round | None = None
    speed: float = 1
    dailyTarget: Count = 30
    studyTopic: Literal["auto", "audit", "finance", "office"] = "auto"
    avatar: Literal["Amanda", "Iris", "shiba", "pin-port", "pin-n1", "pin-tokyo", "pin-press"] = "shiba"
    speaker: Literal["Amanda", "Iris"] = "Amanda"

    @model_validator(mode="after")
    def check_preferences(self) -> Self:
        for turn, cards in self.skillMemory.items():
            if any(
                mode in cards and not TURNS[turn].get(mode) for mode in ("order", "ending", "blank", "match")
            ):
                raise ValueError("Unavailable exercise for turn")
        if self.speed not in (0.9, 1, 1.15) or self.dailyTarget not in (10, 30, 50):
            raise ValueError("Unsupported study preferences")
        for values in (self.done, self.saved, self.gold, self.rewards):
            if len(set(values)) != len(values):
                raise ValueError("Duplicate item")
        return self


class Save(Strict):
    revision: Count
    progress: Progress
