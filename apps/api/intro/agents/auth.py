"""에이전트 API의 Bearer 인증과 범위 검사."""

from datetime import timedelta

from django.utils import timezone
from ninja.errors import HttpError
from ninja.security import HttpBearer

from intro.common.ratelimit import hit
from intro.security.rls import set_current_owner

from . import tokens

PER_MINUTE = 120  # 토큰별 분당 호출 한도


class AgentTokenAuth(HttpBearer):
    """Authorization: Bearer <토큰>. 세션 쿠키는 보지 않으므로 CSRF 검사도 필요 없다."""

    def authenticate(self, request, token):
        row = tokens.find(token)
        if row is None:
            return None
        if not hit(f"agent:{row.pk}", limit=PER_MINUTE, window_seconds=60):
            raise HttpError(429, "rate_limited")
        now = timezone.now()
        if row.last_used_at is None or now - row.last_used_at > timedelta(minutes=1):
            type(row).objects.filter(pk=row.pk).update(last_used_at=now)
        request.agent_token = row
        request.user = row.owner
        set_current_owner(row.owner_id)
        return row


def require_scope(request, scope: str) -> None:
    if scope not in request.agent_token.scopes:
        raise HttpError(403, "insufficient_scope")
