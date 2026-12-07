"""고객센터 문의 API 모양.

입력은 extra="forbid"라서 모르는 키가 있으면 422로 막힌다(bank_schemas와 같은 규칙).

오류 메시지에는 입력값을 넣지 않는다.
"""

from __future__ import annotations

import re
from datetime import datetime
from typing import Literal
from uuid import UUID

from ninja import Schema
from pydantic import BaseModel, ConfigDict, Field, field_validator

from .models import Inquiry

CategoryValue = Literal["start", "resume", "autofill", "japan", "ai", "library", "account", "other"]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class InquiryIn(_Strict):
    category: CategoryValue
    subject: str = Field(min_length=1, max_length=100)
    body: str = Field(min_length=10, max_length=3000)
    lang: Literal["ko", "en"] = "ko"

    @field_validator("subject", mode="before")
    @classmethod
    def _clean_subject(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        return re.sub(r"\s+", " ", value).strip()

    @field_validator("body", mode="before")
    @classmethod
    def _clean_body(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        return value.replace("\r\n", "\n").replace("\r", "\n").strip()


class InquiryOut(Schema):
    id: UUID
    category: str
    subject: str
    body: str
    lang: str
    status: str
    answer: str
    created_at: datetime
    answered_at: datetime | None

    @staticmethod
    def resolve_answer(obj: Inquiry) -> str:
        # 운영자가 쓰다 만 답이 새지 않도록 답변 완료일 때만 돌려준다.
        return obj.answer if obj.status == Inquiry.Status.ANSWERED else ""
