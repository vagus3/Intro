"""OAuth 위임 1단계: 인가 서버·보호 자원 메타데이터와 클라이언트 동적 등록.

MCP 클라이언트(Claude 등)가 "연결"을 누르면 이 메타데이터로 인가 서버를 찾고, 동적 등록으로
client_id를 받은 뒤 인가 코드(PKCE) 흐름으로 들어온다. 인가·토큰 엔드포인트는 다음 단계에서 붙인다.
공개 클라이언트만 지원한다(비밀 없음, S256 PKCE 필수).
"""

import base64
import hashlib
import ipaddress
import json
import re
import secrets
from datetime import timedelta
from urllib.parse import urlsplit

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

from intro.audit.service import record
from intro.common.ratelimit import hit

from . import tokens
from .models import ALL_SCOPES, AgentToken, OAuthClient, OAuthCode, OAuthRefresh

MAX_REDIRECTS = 5
MAX_NAME = 60
REGISTER_PER_MINUTE = 10  # IP별
MAX_BODY = 8192


def issuer() -> str:
    """에이전트가 보는 공개 출처. 웹이 /api/agent/*와 /.well-known/*를 이 서버로 넘긴다."""
    return settings.FRONTEND_URL.rstrip("/")


def _error(code: str, description: str, status: int = 400) -> JsonResponse:
    response = JsonResponse({"error": code, "error_description": description}, status=status)
    response["Cache-Control"] = "no-store"
    return response


@require_GET
def protected_resource_metadata(request) -> JsonResponse:
    """RFC 9728. 401 응답의 WWW-Authenticate가 이 주소를 가리킨다."""
    base = issuer()
    return JsonResponse(
        {
            "resource": f"{base}/api/agent/mcp",
            "authorization_servers": [base],
            "scopes_supported": list(ALL_SCOPES),
            "bearer_methods_supported": ["header"],
            "resource_name": "Intro",
        }
    )


@require_GET
def authorization_server_metadata(request) -> JsonResponse:
    """RFC 8414."""
    base = issuer()
    return JsonResponse(
        {
            "issuer": base,
            "authorization_endpoint": f"{base}/oauth/authorize",
            "token_endpoint": f"{base}/api/agent/oauth/token",
            "revocation_endpoint": f"{base}/api/agent/oauth/revoke",
            "registration_endpoint": f"{base}/api/agent/oauth/register",
            "scopes_supported": list(ALL_SCOPES),
            "response_types_supported": ["code"],
            "grant_types_supported": ["authorization_code", "refresh_token"],
            "token_endpoint_auth_methods_supported": ["none"],
            "revocation_endpoint_auth_methods_supported": ["none"],
            "code_challenge_methods_supported": ["S256"],
        }
    )


def _valid_redirect(uri: object) -> bool:
    """https 주소, 또는 로컬 앱용 루프백 http. 정확히 일치로만 쓰므로 와일드카드는 없다."""
    if not isinstance(uri, str) or len(uri) > 300:
        return False
    try:
        parts = urlsplit(uri)
        host = parts.hostname
        parts.port  # noqa: B018 - 잘못된 포트면 ValueError
    except ValueError:
        return False
    if not host or parts.fragment or parts.username or parts.password:
        return False
    if parts.scheme == "https":
        return True
    if parts.scheme != "http":
        return False
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


@csrf_exempt
@require_POST
def register_client(request):
    """RFC 7591 동적 클라이언트 등록(공개 클라이언트만)."""
    ip = request.META.get("REMOTE_ADDR", "")
    if not hit(f"oauth-register:{ip}", limit=REGISTER_PER_MINUTE, window_seconds=60):
        return _error("temporarily_unavailable", "too many registrations", 429)
    if len(request.body) > MAX_BODY:
        return _error("invalid_client_metadata", "body too large")
    try:
        body = json.loads(request.body)
    except ValueError:
        return _error("invalid_client_metadata", "body must be JSON")
    if not isinstance(body, dict):
        return _error("invalid_client_metadata", "body must be an object")

    name = body.get("client_name")
    if not isinstance(name, str) or not name.strip() or len(name.strip()) > MAX_NAME:
        return _error("invalid_client_metadata", f"client_name is required (max {MAX_NAME} chars)")
    uris = body.get("redirect_uris")
    if (
        not isinstance(uris, list)
        or not 1 <= len(uris) <= MAX_REDIRECTS
        or not all(_valid_redirect(u) for u in uris)
    ):
        return _error(
            "invalid_redirect_uri",
            f"1-{MAX_REDIRECTS} redirect_uris: https, or http on a loopback address, no fragment",
        )
    if body.get("token_endpoint_auth_method", "none") != "none":
        return _error("invalid_client_metadata", "only public clients (token_endpoint_auth_method none)")
    grants = body.get("grant_types", ["authorization_code"])
    if not isinstance(grants, list) or not set(grants) <= {"authorization_code", "refresh_token"}:
        return _error("invalid_client_metadata", "grant_types: authorization_code, refresh_token")
    types = body.get("response_types", ["code"])
    if types != ["code"]:
        return _error("invalid_client_metadata", "response_types: code")

    client = OAuthClient.objects.create(name=name.strip(), redirect_uris=list(dict.fromkeys(uris)))
    response = JsonResponse(
        {
            "client_id": str(client.pk),
            "client_name": client.name,
            "redirect_uris": client.redirect_uris,
            "token_endpoint_auth_method": "none",
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
            "client_id_issued_at": int(client.created_at.timestamp()),
        },
        status=201,
    )
    response["Cache-Control"] = "no-store"
    return response


# ---- 인가 코드 발급과 토큰 교환 -------------------------------------------------------------

ACCESS_TOKEN_SECONDS = 3600
_CHALLENGE = re.compile(r"^[A-Za-z0-9_-]{43}$")  # S256: SHA-256을 base64url(패딩 없음)로 쓴 값


def valid_challenge(value: object) -> bool:
    return isinstance(value, str) and _CHALLENGE.match(value) is not None


def check_request(client_id: str, redirect_uri: str) -> OAuthClient | None:
    """등록된 클라이언트이고 리다이렉트 주소가 정확히 등록된 값이면 클라이언트를, 아니면 None."""
    try:
        client = OAuthClient.objects.filter(pk=client_id).first()
    except (ValueError, TypeError, ValidationError):  # 잘못된 UUID
        return None
    if client is None or redirect_uri not in client.redirect_uris:
        return None
    return client


def resource_ok(resource: str) -> bool:
    """RFC 8707 resource는 우리 MCP 또는 에이전트 API 주소일 때만 받는다."""
    base = issuer()
    return resource in ("", f"{base}/api/agent/mcp", f"{base}/api/agent/v1")


def issue_code(owner, client: OAuthClient, *, scopes, redirect_uri, code_challenge, resource) -> str:
    raw = secrets.token_urlsafe(32)
    OAuthCode.objects.create(
        code_hash=tokens.hash_token(raw),
        client=client,
        owner=owner,
        scopes=sorted(set(scopes)),
        redirect_uri=redirect_uri,
        code_challenge=code_challenge,
        resource=resource,
        expires_at=timezone.now() + timedelta(seconds=OAuthCode.TTL_SECONDS),
    )
    return raw


def _token_error(code: str, description: str, status: int = 400) -> JsonResponse:
    response = _error(code, description, status)
    response["Pragma"] = "no-cache"
    return response


def _pkce_ok(verifier: str, challenge: str) -> bool:
    digest = hashlib.sha256(verifier.encode("ascii", "ignore")).digest()
    expected = base64.urlsafe_b64encode(digest).rstrip(b"=").decode()
    return secrets.compare_digest(expected, challenge)


def _revoke_connection(client, owner, now) -> None:
    AgentToken.objects.filter(client=client, owner=owner, revoked_at__isnull=True).update(revoked_at=now)


def _issue_pair(client, owner, scopes, now) -> tuple[AgentToken, str, str]:
    """같은 앱의 이전 연결을 대체하고 (접근 토큰 행, 접근 토큰, 갱신 토큰)을 만든다."""
    _revoke_connection(client, owner, now)
    token, raw = tokens.issue(
        owner, name=client.name, scopes=scopes, seconds=ACCESS_TOKEN_SECONDS, client=client
    )
    refresh = secrets.token_urlsafe(32)
    OAuthRefresh.objects.create(
        refresh_hash=tokens.hash_token(refresh),
        client=client,
        owner=owner,
        token=token,
        scopes=token.scopes,
        expires_at=now + timedelta(days=OAuthRefresh.TTL_DAYS),
    )
    return token, raw, refresh


def _token_response(token: AgentToken, raw: str, refresh: str) -> JsonResponse:
    response = JsonResponse(
        {
            "access_token": raw,
            "token_type": "Bearer",
            "expires_in": ACCESS_TOKEN_SECONDS,
            "refresh_token": refresh,
            "scope": " ".join(token.scopes),
        }
    )
    response["Cache-Control"] = "no-store"
    response["Pragma"] = "no-cache"
    return response


@csrf_exempt
@require_POST
def token_endpoint(request):
    """인가 코드 또는 갱신 토큰을 접근 토큰으로 바꾼다(RFC 6749, PKCE 필수). 공개 클라이언트라 비밀은 없다."""
    ip = request.META.get("REMOTE_ADDR", "")
    if not hit(f"oauth-token:{ip}", limit=60, window_seconds=60):
        return _token_error("temporarily_unavailable", "too many requests", 429)
    grant = request.POST.get("grant_type")
    if grant == "authorization_code":
        return _exchange_code(request.POST)
    if grant == "refresh_token":
        return _refresh(request.POST)
    return _token_error("unsupported_grant_type", "authorization_code or refresh_token")


def _exchange_code(form):
    code, verifier = form.get("code", ""), form.get("code_verifier", "")
    if not code or not 43 <= len(verifier) <= 128 or len(code) > 200:
        return _token_error("invalid_request", "code and code_verifier (43-128 chars) are required")

    now = timezone.now()
    with transaction.atomic():
        row = (
            OAuthCode.objects.select_for_update()
            .select_related("client", "owner")
            .filter(code_hash=tokens.hash_token(code))
            .first()
        )
        # 한 번만 쓸 수 있다. 이미 쓴 코드가 다시 오면 그 코드로 만든 연결도 폐기한다(탈취 의심).
        if row is not None and row.used_at is not None:
            _revoke_connection(row.client, row.owner, now)
            return _token_error("invalid_grant", "code already used")
        if (
            row is None
            or row.expires_at <= now
            or not row.owner.is_active
            or form.get("client_id") != str(row.client_id)
            or form.get("redirect_uri") != row.redirect_uri
            or (form.get("resource") and form.get("resource") != row.resource)
            or not _pkce_ok(verifier, row.code_challenge)
        ):
            return _token_error("invalid_grant", "invalid, expired or mismatched code")
        row.used_at = now
        row.save(update_fields=["used_at"])
        token, raw, refresh = _issue_pair(row.client, row.owner, row.scopes, now)
    record(
        "agent.oauth.token",
        actor=row.owner,
        subject_id=row.owner.pk,
        target=token,
        meta={"client": row.client.name, "scopes": token.scopes},
    )
    return _token_response(token, raw, refresh)


def _refresh(form):
    raw_refresh = form.get("refresh_token", "")
    if not raw_refresh or len(raw_refresh) > 200:
        return _token_error("invalid_request", "refresh_token is required")
    now = timezone.now()
    with transaction.atomic():
        row = (
            OAuthRefresh.objects.select_for_update()
            .select_related("client", "owner", "token")
            .filter(refresh_hash=tokens.hash_token(raw_refresh))
            .first()
        )
        if row is None or form.get("client_id") != str(row.client_id):
            return _token_error("invalid_grant", "invalid refresh token")
        # 이미 쓴 갱신 토큰이 다시 오면 탈취로 보고 이 앱의 연결을 모두 폐기한다.
        if row.used_at is not None:
            _revoke_connection(row.client, row.owner, now)
            return _token_error("invalid_grant", "refresh token already used")
        if row.expires_at <= now or row.token.revoked_at is not None or not row.owner.is_active:
            return _token_error("invalid_grant", "invalid refresh token")
        row.used_at = now
        row.save(update_fields=["used_at"])
        token, raw, refresh = _issue_pair(row.client, row.owner, row.scopes, now)
    record(
        "agent.oauth.refresh",
        actor=row.owner,
        subject_id=row.owner.pk,
        target=token,
        meta={"client": row.client.name},
    )
    return _token_response(token, raw, refresh)


@csrf_exempt
@require_POST
def revoke_endpoint(request):
    """RFC 7009: 앱이 스스로 연결을 끊는다. 모르는 값이어도 200(존재 여부를 알려 주지 않는다)."""
    ip = request.META.get("REMOTE_ADDR", "")
    if not hit(f"oauth-revoke:{ip}", limit=60, window_seconds=60):
        return _token_error("temporarily_unavailable", "too many requests", 429)
    raw, client_id = request.POST.get("token", ""), request.POST.get("client_id", "")
    if raw and len(raw) <= 200:
        digest = tokens.hash_token(raw)
        now = timezone.now()
        token = AgentToken.objects.filter(token_hash=digest, client_id=client_id or None).first()
        if token is None:
            refresh = (
                OAuthRefresh.objects.select_related("token")
                .filter(refresh_hash=digest, client_id=client_id or None)
                .first()
            )
            token = refresh.token if refresh else None
        if token is not None and token.revoked_at is None:
            AgentToken.objects.filter(pk=token.pk).update(revoked_at=now)
            record("agent.oauth.revoke", actor=token.owner, subject_id=token.owner_id, target=token)
    response = HttpResponse(status=200)
    response["Cache-Control"] = "no-store"
    return response
