from django.conf import settings
from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path

from intro.agents import oauth
from intro.agents.agent_api import agent_api
from intro.agents.mcp import mcp_endpoint
from intro.ai.views import answer_feedback, recommend_items, translate_resume
from intro.api import api
from intro.applications.stream import generate_answer_stream
from intro.billing.webhook import toss_webhook


def healthz(_request):
    return JsonResponse({"status": "ok"})


urlpatterns = [
    path(settings.ADMIN_URL, admin.site.urls),
    # allauth: headless API(/_allauth/browser/v1/...) + 소셜 로그인 콜백(/accounts/...)
    path("_allauth/", include("allauth.headless.urls")),
    path("accounts/", include("allauth.urls")),
    # AI 생성 스트림(SSE). CSRF 검사를 Django 미들웨어가 그대로 수행하도록 일반 뷰로 둔다.
    path(
        "api/v1/answers/<uuid:answer_id>/generate",
        generate_answer_stream,
        name="answer-generate",
    ),
    # 이력서 번역(한국어 → 일본어). Ninja 경로보다 먼저 둔다.
    path("api/v1/ai/translate", translate_resume, name="ai-translate"),
    # 답변 피드백(한 문항). 같은 이유로 Ninja 경로보다 먼저 둔다.
    path("api/v1/ai/feedback", answer_feedback, name="ai-feedback"),
    path("api/v1/ai/recommend", recommend_items, name="ai-recommend"),
    # 토스페이먼츠 웹훅(서버 간 호출, 세션·CSRF 없음). 본문을 믿지 않고 결제를 다시 조회한다.
    path("api/v1/billing/webhook", toss_webhook, name="billing-webhook"),
    path("api/agent/mcp", mcp_endpoint, name="agent-mcp"),
    path("api/agent/oauth/register", oauth.register_client, name="oauth-register"),
    path("api/agent/oauth/token", oauth.token_endpoint, name="oauth-token"),
    path("api/agent/oauth/revoke", oauth.revoke_endpoint, name="oauth-revoke"),
    path(".well-known/oauth-protected-resource", oauth.protected_resource_metadata),
    path(".well-known/oauth-protected-resource/api/agent/mcp", oauth.protected_resource_metadata),
    path(".well-known/oauth-authorization-server", oauth.authorization_server_metadata),
    path("api/agent/v1/", agent_api.urls),
    path("api/v1/", api.urls),
    path("healthz", healthz),
]
