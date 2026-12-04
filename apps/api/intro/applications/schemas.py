from datetime import datetime
from typing import Literal
from uuid import UUID

from ninja import Schema
from pydantic import Field

Basis = Literal["with_spaces", "without_spaces", "bytes"]


class CountRule(Schema):
    unit: Literal["grapheme", "code_point", "utf16"] = "grapheme"
    newline: Literal["lf", "crlf"] = "lf"
    encoding: Literal["utf8", "cp949", "shift_jis"] = "utf8"
    normalize: bool = True


class QuestionIn(Schema):
    prompt: str = Field(min_length=1, max_length=1000)
    limit_max: int | None = Field(default=None, ge=1, le=20000)
    limit_basis: Basis = "with_spaces"
    count_rule: CountRule = Field(default_factory=CountRule)


class PostingIn(Schema):
    source: str = "other"
    company: str = Field(min_length=1, max_length=120)
    role: str = Field(min_length=1, max_length=120)
    url: str | None = Field(default=None, max_length=2000)
    deadline: datetime | None = None
    questions: list[QuestionIn] = Field(default_factory=list, max_length=20)


class Counts(Schema):
    chars_with_spaces: int
    chars_without_spaces: int
    bytes: int
    lines: int
    unencodable: int


class LimitStatus(Schema):
    used: int
    max: int
    remaining: int
    over: bool
    under: bool
    ratio: float


class AnswerOut(Schema):
    id: UUID
    body: str
    counts: Counts
    status: LimitStatus | None
    cited_experience_ids: list[UUID]
    updated_at: datetime


class QuestionOut(Schema):
    id: UUID
    order: int
    prompt: str
    limit_max: int | None
    limit_basis: Basis
    count_rule: CountRule
    answer: AnswerOut


class PostingSummary(Schema):
    id: UUID
    source: str
    status: str
    company: str
    role: str
    deadline: datetime | None
    question_count: int
    created_at: datetime


class PostingDetail(PostingSummary):
    url: str | None
    questions: list[QuestionOut]


class AnswerIn(Schema):
    body: str = Field(max_length=20000)


class VersionOut(Schema):
    id: UUID
    source: str
    created_at: datetime
    preview: str
    meta: dict


class CountIn(Schema):
    text: str = Field(max_length=50000)
    rule: CountRule = Field(default_factory=CountRule)
    limit_max: int | None = Field(default=None, ge=1)
    limit_basis: Basis = "with_spaces"


class CountOut(Schema):
    implementation: str
    counts: Counts
    status: LimitStatus | None
