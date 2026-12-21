"""에이전트 접근 토큰: 사용자가 발급해 AI 에이전트에게 주는 범위 제한 토큰.

- 토큰 원문은 발급 응답에서 한 번만 보여 주고, 서버에는 SHA-256 해시만 저장한다.
  토큰은 256비트 난수라서 느린 해시가 필요 없고, 해시로 바로 조회할 수 있다.
- 이 테이블에는 RLS를 걸지 않는다. 인증 시점에는 소유자를 아직 모르고 해시로 먼저 찾아야 하기 때문이다.
  개인정보는 없고(이름·범위·해시), 목록·폐기는 항상 소유자 필터(`for_owner`)로 한다.
"""

from django.conf import settings
from django.db import models
from django.utils import timezone

from intro.common.ids import uuid7
from intro.common.models import OwnedModel
from intro.security.sealed import SealedJSON

SCOPE_RESUME_READ = "resume:read"
SCOPE_BANK_READ = "bank:read"
SCOPE_POSTINGS_READ = "postings:read"
# 쓰기 범위는 문서를 통째로 바꾼다. 바꾸기 전 내용은 AgentBackup에 남겨 사용자가 되돌릴 수 있게 한다.
# 답변 초안 생성(drafts:generate)은 열지 않는다: 에이전트가 직접 쓰면 되고,
# 사용자의 AI 한도를 쓰게 되기 때문이다.
SCOPE_RESUME_WRITE = "resume:write"
SCOPE_BANK_WRITE = "bank:write"
READ_SCOPES = (SCOPE_RESUME_READ, SCOPE_BANK_READ, SCOPE_POSTINGS_READ)
WRITE_SCOPES = (SCOPE_RESUME_WRITE, SCOPE_BANK_WRITE)
ALL_SCOPES = READ_SCOPES + WRITE_SCOPES


class AgentToken(OwnedModel):
    name = models.CharField(max_length=60)
    prefix = models.CharField(max_length=16, help_text="목록에서 알아볼 수 있게 보여 주는 토큰 앞부분")
    token_hash = models.CharField(max_length=64, unique=True)
    scopes = models.JSONField(default=list)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)
    last_used_at = models.DateTimeField(null=True, blank=True)
    # OAuth로 연결된 토큰이면 어느 앱인지. 직접 발급한 토큰은 비어 있다.
    client = models.ForeignKey(
        "agents.OAuthClient", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    def __str__(self) -> str:
        return f"agent-token:{self.prefix}"

    @property
    def client_name(self) -> str | None:
        return self.client.name if self.client_id else None

    @property
    def is_active(self) -> bool:
        return self.revoked_at is None and self.expires_at > timezone.now()


class AgentBackup(OwnedModel):
    """에이전트가 문서를 바꾸기 직전(또는 되돌리기 직전)의 내용. 사용자가 "되돌리기"로 복원한다.

    내용은 원본 문서와 같이 사용자별 키로 봉인한다. 계정당 최근 20개만 남긴다.
    """

    SEAL_NAMESPACE = "agents.backup"
    KEEP = 20

    class Reason(models.TextChoices):
        AGENT = "agent", "에이전트가 바꾸기 전"
        RESTORE = "restore", "되돌리기 전"

    doc_type = models.CharField(max_length=32, help_text="resume:source|ja|en 또는 bank:items|variants")
    version_before = models.PositiveIntegerField()
    reason = models.CharField(max_length=10, choices=Reason.choices, default=Reason.AGENT)
    token_name = models.CharField(max_length=60, blank=True)
    data_ct = models.BinaryField(editable=False)
    data = SealedJSON("data_ct")


class OAuthClient(models.Model):
    """OAuth로 연결하려는 MCP 클라이언트(공개 클라이언트, 비밀 없음). 동적 등록(RFC 7591)으로 만든다.

    사용자 소유 데이터가 아니라서(이름·리다이렉트 주소뿐) RLS를 걸지 않는다.
    이름은 등록한 쪽이 정한 값이라 검증된 것이 아니다. 동의 화면에서 그렇게 안내한다.
    """

    id = models.UUIDField(primary_key=True, default=uuid7, editable=False)
    name = models.CharField(max_length=60)
    redirect_uris = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return f"oauth-client:{self.name}"


class OAuthCode(models.Model):
    """인가 코드: 동의 직후 한 번만 토큰으로 바꿀 수 있는 짧은 수명의 값. 해시만 저장한다.

    인증 전에(토큰 엔드포인트에서) 해시로 찾으므로 RLS를 걸지 않는다. 개인정보는 없다.
    """

    TTL_SECONDS = 60

    id = models.UUIDField(primary_key=True, default=uuid7, editable=False)
    code_hash = models.CharField(max_length=64, unique=True)
    client = models.ForeignKey(OAuthClient, on_delete=models.CASCADE, related_name="+")
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    scopes = models.JSONField(default=list)
    redirect_uri = models.CharField(max_length=300)
    code_challenge = models.CharField(max_length=64)
    resource = models.CharField(max_length=300, blank=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return f"oauth-code:{self.client_id}"


class OAuthRefresh(models.Model):
    """갱신 토큰: 만료된 접근 토큰을 다시 받는 데 한 번만 쓴다(쓸 때마다 새 것으로 회전). 해시만 저장한다.

    접근 토큰(`token`)에 매여 있어서, 사용자가 그 토큰(연결)을 폐기하면 갱신도 못 쓴다.
    이미 쓴 갱신 토큰이 다시 오면 탈취로 보고 그 앱의 연결을 모두 폐기한다.
    """

    TTL_DAYS = 30

    id = models.UUIDField(primary_key=True, default=uuid7, editable=False)
    refresh_hash = models.CharField(max_length=64, unique=True)
    client = models.ForeignKey(OAuthClient, on_delete=models.CASCADE, related_name="+")
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    token = models.ForeignKey(AgentToken, on_delete=models.CASCADE, related_name="+")
    scopes = models.JSONField(default=list)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return f"oauth-refresh:{self.client_id}"
