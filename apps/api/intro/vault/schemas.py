from datetime import date, datetime
from uuid import UUID

from ninja import Schema
from pydantic import Field

MAX_FIELD = 4000  # 남용·과도한 LLM 비용 방지용 상한


class Star(Schema):
    situation: str = Field(default="", max_length=MAX_FIELD)
    task: str = Field(default="", max_length=MAX_FIELD)
    action: str = Field(default="", max_length=MAX_FIELD)
    result: str = Field(default="", max_length=MAX_FIELD)


class ExperienceIn(Schema):
    kind: str = "project"
    title: str = Field(min_length=1, max_length=200)
    star: Star
    tags: list[str] = Field(default_factory=list, max_length=20)
    started_on: date | None = None
    ended_on: date | None = None


class ExperiencePatch(Schema):
    kind: str | None = None
    title: str | None = Field(default=None, min_length=1, max_length=200)
    star: Star | None = None
    tags: list[str] | None = Field(default=None, max_length=20)
    started_on: date | None = None
    ended_on: date | None = None


class ExperienceOut(Schema):
    id: UUID
    kind: str
    title: str
    star: Star
    tags: list[str]
    started_on: date | None
    ended_on: date | None
    created_at: datetime
    updated_at: datetime


class ResumeDocIn(Schema):
    version: int = Field(ge=0)
    data: dict


class ResumeDocOut(Schema):
    kind: str
    version: int
    data: dict | None
    updated_at: datetime | None
