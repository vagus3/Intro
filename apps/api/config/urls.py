from django.conf import settings
from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path

from intro.ai.draft import draft_stream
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
    # 작업실 초안(저장하지 않는 스트림). 서버 공고에 묶인 answers/<id>/generate와 다르다.
    path("api/v1/ai/draft", draft_stream, name="ai-draft"),
    # 토스페이먼츠 웹훅(서버 간 호출, 세션·CSRF 없음). 본문을 믿지 않고 결제를 다시 조회한다.
    path("api/v1/billing/webhook", toss_webhook, name="billing-webhook"),
    path("api/v1/", api.urls),
    path("healthz", healthz),
]
