"""에이전트 접근 토큰: 사용자가 발급해 AI 에이전트에게 주는 범위 제한 토큰.

- 토큰 원문은 발급 응답에서 한 번만 보여 주고, 서버에는 SHA-256 해시만 저장한다.
  토큰은 256비트 난수라서 느린 해시가 필요 없고, 해시로 바로 조회할 수 있다.
- 이 테이블에는 RLS를 걸지 않는다. 인증 시점에는 소유자를 아직 모르고 해시로 먼저 찾아야 하기 때문이다.
  개인정보는 없고(이름·범위·해시), 목록·폐기는 항상 소유자 필터(`for_owner`)로 한다.
"""

from django.db import models
from django.utils import timezone

from intro.common.models import OwnedModel

# 1단계는 읽기 범위만 있다. 쓰기·초안 생성 범위는 뒤 단계에서 따로 추가한다.
SCOPE_RESUME_READ = "resume:read"
SCOPE_BANK_READ = "bank:read"
SCOPE_POSTINGS_READ = "postings:read"
READ_SCOPES = (SCOPE_RESUME_READ, SCOPE_BANK_READ, SCOPE_POSTINGS_READ)
ALL_SCOPES = READ_SCOPES


class AgentToken(OwnedModel):
    name = models.CharField(max_length=60)
    prefix = models.CharField(max_length=16, help_text="목록에서 알아볼 수 있게 보여 주는 토큰 앞부분")
    token_hash = models.CharField(max_length=64, unique=True)
    scopes = models.JSONField(default=list)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)
    last_used_at = models.DateTimeField(null=True, blank=True)

    def __str__(self) -> str:
        return f"agent-token:{self.prefix}"

    @property
    def is_active(self) -> bool:
        return self.revoked_at is None and self.expires_at > timezone.now()
