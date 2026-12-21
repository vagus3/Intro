"""OAuth 위임 1단계: 인가 서버·보호 자원 메타데이터와 클라이언트 동적 등록.

MCP 클라이언트(Claude 등)가 "연결"을 누르면 이 메타데이터로 인가 서버를 찾고, 동적 등록으로
client_id를 받은 뒤 인가 코드(PKCE) 흐름으로 들어온다. 인가·토큰 엔드포인트는 다음 단계에서 붙인다.
공개 클라이언트만 지원한다(비밀 없음, S256 PKCE 필수).
"""

import ipaddress
import json
from urllib.parse import urlsplit

from django.conf import settings
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

from intro.common.ratelimit import hit

from .models import ALL_SCOPES, OAuthClient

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
