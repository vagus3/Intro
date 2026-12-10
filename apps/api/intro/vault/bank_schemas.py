"""경험 보관함 API 모양. 웹의 vault-items.ts·resume-variants.ts·job-site-accounts.ts와 한도를 맞춘다.

모든 입력 모델은 extra="forbid"라서 모르는 키가 있으면 422로 막힌다(resume.py와 같은 규칙).
"""

from __future__ import annotations

import re
from datetime import datetime
from typing import Literal

from ninja import Schema
from pydantic import BaseModel, ConfigDict, Field, field_validator


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


def _not_blank(value: str) -> str:
    if not value.strip():
        raise ValueError("blank")
    return value


class LinkIn(_Strict):
    id: str = Field(min_length=1, max_length=64)
    url: str = Field(max_length=2000, pattern=r"^https?://")


class StarIn(_Strict):
    situation: str = Field(default="", max_length=2000)
    task: str = Field(default="", max_length=2000)
    action: str = Field(default="", max_length=2000)
    result: str = Field(default="", max_length=2000)


class ItemIn(_Strict):
    id: str = Field(min_length=1, max_length=64)
    kind: Literal["skill", "trait", "activity"]
    title: str = Field(min_length=1, max_length=120)
    detail: str = Field(default="", max_length=2000)
    level: Literal["", "learning", "used", "confident"] = ""
    category: Literal["", "club", "external", "award", "certificate", "volunteer", "education", "other"] = ""
    org: str = Field(default="", max_length=120)
    period: str = Field(default="", max_length=60)
    links: list[LinkIn] = Field(default_factory=list, max_length=5)
    star: StarIn | None = None
    tags: list[str] = Field(default_factory=list, max_length=10)
    updated: str = Field(default="", max_length=40)

    @field_validator("title")
    @classmethod
    def _title(cls, value: str) -> str:
        return _not_blank(value)

    @field_validator("tags")
    @classmethod
    def _tags(cls, value: list[str]) -> list[str]:
        if any(not 1 <= len(tag) <= 20 for tag in value):
            raise ValueError("tag length")
        return value


class ItemsData(_Strict):
    items: list[ItemIn] = Field(default_factory=list, max_length=200)


class ItemsPut(_Strict):
    version: int = Field(ge=0)
    data: ItemsData


class VariantIn(_Strict):
    id: str = Field(min_length=1, max_length=64)
    posting: str = Field(min_length=1, max_length=80)
    company: str = Field(default="", max_length=120)
    role: str = Field(default="", max_length=120)
    order: list[str] = Field(default_factory=list, max_length=80)
    body: str = Field(default="", max_length=4000)
    motivation: str = Field(default="", max_length=2000)
    results: dict[str, str] = Field(default_factory=dict)
    tips: dict[str, str] = Field(default_factory=dict)
    created: str = Field(default="", max_length=40)
    updated: str = Field(default="", max_length=40)

    @field_validator("order")
    @classmethod
    def _order(cls, value: list[str]) -> list[str]:
        for ref in value:
            if len(ref) > 80 or not (ref.startswith("entry:") or ref.startswith("item:")):
                raise ValueError("order ref")
        return value

    @field_validator("results")
    @classmethod
    def _results(cls, value: dict[str, str]) -> dict[str, str]:
        if len(value) > 40 or any(len(k) > 80 or len(v) > 2000 for k, v in value.items()):
            raise ValueError("results")
        return value

    @field_validator("tips")
    @classmethod
    def _tips(cls, value: dict[str, str]) -> dict[str, str]:
        if len(value) > 40 or any(len(k) > 80 or len(v) > 300 for k, v in value.items()):
            raise ValueError("tips")
        return value


class VariantsData(_Strict):
    variants: list[VariantIn] = Field(default_factory=list, max_length=30)


class VariantsPut(_Strict):
    version: int = Field(ge=0)
    data: VariantsData


SITE_ID = r"^[a-z0-9][a-z0-9-]{0,39}$"
ISO_TIME = r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$"


class AccountIn(_Strict):
    """채용 사이트 하나의 계정 표시. 아이디·비밀번호·쿠키는 받지 않는다(받을 칸이 없다)."""

    site: str = Field(pattern=SITE_ID, description="채용 사이트 id(job-sites.json).")
    state: Literal["opened", "joined"] = Field(description="opened: 가입 페이지를 열어 봄, joined: 가입함.")
    session: Literal["", "in", "out"] = Field(
        default="", description="연결 확장이 마지막으로 본 로그인 상태(in·out). 모르면 빈 값."
    )
    checked: str = Field(default="", max_length=40, description="확장이 로그인 상태를 본 시각(ISO 8601).")
    updated: str = Field(max_length=40, pattern=ISO_TIME, description="사용자가 마지막으로 바꾼 시각.")

    @field_validator("checked")
    @classmethod
    def _checked(cls, value: str) -> str:
        if value and not re.match(ISO_TIME, value):
            raise ValueError("checked")
        return value


class AccountsData(_Strict):
    accounts: list[AccountIn] = Field(default_factory=list, max_length=50)


class AccountsPut(_Strict):
    version: int = Field(ge=0)
    data: AccountsData


class BankDocOut(Schema):
    kind: str = Field(
        description="문서 종류: items(보관함 항목), variants(공고별 이력서), accounts(채용 사이트 계정)."
    )
    version: int = Field(description="현재 버전. 문서가 없으면 0. 저장할 때마다 1씩 오릅니다.")
    data: dict | None = Field(
        description="문서 내용({items: [...]}, {variants: [...]} 또는 {accounts: [...]}). 없으면 null."
    )
    updated_at: datetime | None = Field(description="마지막 저장 시각. 문서가 없으면 null.")
