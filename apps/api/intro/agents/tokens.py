"""토큰 만들기·확인하기."""

import hashlib
import secrets
from datetime import timedelta

from django.utils import timezone

from .models import AgentToken

TOKEN_PREFIX = "intro_at_"  # noqa: S105
DEFAULT_DAYS = 30
MAX_DAYS = 90
MAX_ACTIVE_TOKENS = 10


def hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def active_tokens(owner):
    return AgentToken.objects.for_owner(owner).filter(revoked_at__isnull=True, expires_at__gt=timezone.now())


def issue(
    owner, *, name: str, scopes: list[str], days: int = 0, seconds: int = 0, client=None
) -> tuple[AgentToken, str]:
    """토큰을 만들고 (행, 원문)을 돌려준다. 원문은 이 값으로만 얻을 수 있다."""
    raw = TOKEN_PREFIX + secrets.token_urlsafe(32)
    row = AgentToken.objects.create(
        owner=owner,
        name=name,
        prefix=raw[: len(TOKEN_PREFIX) + 6],
        token_hash=hash_token(raw),
        scopes=sorted(set(scopes)),
        expires_at=timezone.now() + timedelta(days=days, seconds=seconds),
        client=client,
    )
    return row, raw


def find(raw: str) -> AgentToken | None:
    """유효한 토큰이면 행을, 아니면 None을 돌려준다(없음·폐기·만료·비활성 계정을 구별하지 않는다)."""
    if not raw.startswith(TOKEN_PREFIX) or len(raw) > 200:
        return None
    row = AgentToken.objects.select_related("owner").filter(token_hash=hash_token(raw)).first()
    if row is None or not row.is_active or not row.owner.is_active:
        return None
    return row
