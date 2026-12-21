from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from ninja import Schema
from pydantic import ConfigDict, Field

ScopeValue = Literal["resume:read", "bank:read", "postings:read", "resume:write", "bank:write"]


class TokenCreateIn(Schema):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=60, description="이 토큰을 알아볼 이름. 예: 내 Claude.")
    scopes: list[ScopeValue] = Field(
        min_length=1,
        max_length=5,
        description="허용할 범위. 쓰기 범위(resume:write, bank:write)는 문서를 바꿀 수 있습니다.",
    )
    days: int = Field(default=30, ge=1, le=90, description="유효 기간(일). 최대 90일.")


class TokenOut(Schema):
    id: UUID
    name: str
    prefix: str = Field(description="토큰 앞부분(목록에서 알아보기용). 원문은 다시 볼 수 없습니다.")
    scopes: list[str]
    created_at: datetime
    expires_at: datetime
    last_used_at: datetime | None = None
    revoked_at: datetime | None = None


class TokenCreatedOut(TokenOut):
    token: str = Field(description="토큰 원문. 이 응답에서만 보이며 서버에는 해시만 남습니다.")


class AgentMeOut(Schema):
    token_name: str
    scopes: list[str]
    expires_at: datetime


class BackupOut(Schema):
    id: UUID
    doc_type: str = Field(
        description="문서 종류: resume:source, resume:ja, resume:en, bank:items, bank:variants."
    )
    version_before: int = Field(description="바뀌기 전 문서의 version.")
    reason: str = Field(description="agent(에이전트가 바꾸기 전) 또는 restore(되돌리기 전).")
    token_name: str = Field(description="바꾼 토큰의 이름. 되돌리기 전 백업은 빈 값.")
    created_at: datetime
