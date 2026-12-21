"""OpenAPI 명세 검사: 작업 수, operationId, 태그, 공용 스키마 참조가 모두 맞는지 확인한다."""

import json
import re
from pathlib import Path

import pytest
from django.conf import settings
from django.contrib.admin.views.decorators import staff_member_required
from django.contrib.auth.models import AnonymousUser
from django.core.exceptions import ImproperlyConfigured
from django.http import HttpResponse
from django.test import RequestFactory
from ninja.responses import NinjaJSONEncoder

from intro.api import api, docs_options

EXPECTED_OPERATION_IDS = [
    "getMe",
    "updateConsents",
    "exportMyData",
    "deleteMe",
    "listExperiences",
    "createExperience",
    "getExperience",
    "updateExperience",
    "deleteExperience",
    "getResume",
    "saveResume",
    "getBankItems",
    "saveBankItems",
    "getBankVariants",
    "saveBankVariants",
    "countText",
    "listPostings",
    "createPosting",
    "getPosting",
    "saveAnswer",
    "listAnswerVersions",
    "getPushConfig",
    "subscribePush",
    "unsubscribePush",
    "generateAnswer",
    "translateResume",
    "reviewAnswer",
    "recommendItems",
    "createInquiry",
    "listInquiries",
    "getInquiry",
    "deleteInquiry",
    "listPlans",
    "getBillingConfig",
    "getMyPlan",
    "listMyPayments",
    "startIdentity",
    "completeIdentity",
    "startTrial",
    "createOrder",
    "confirmOrder",
    "startAutoRenew",
    "completeAutoRenew",
    "setAutoRenew",
    "startCardChange",
    "completeCardChange",
    "removeCard",
    "getRefundQuote",
    "refund",
    "getReferral",
    "redeemReferral",
    "listAgentTokens",
    "createAgentToken",
    "revokeAgentToken",
    "listAgentBackups",
    "restoreAgentBackup",
    "getOAuthClient",
    "authorizeOAuthClient",
]

EXPECTED_TAGS = [
    "계정",
    "이력서",
    "경험 보관함",
    "경험 카드",
    "지원서·답변",
    "AI",
    "푸시 알림",
    "고객센터",
    "구독·결제",
    "에이전트 연결",
]

AI_PATHS = {
    "/api/v1/answers/{answer_id}/generate": "generateAnswer",
    "/api/v1/ai/translate": "translateResume",
    "/api/v1/ai/feedback": "reviewAnswer",
    "/api/v1/ai/recommend": "recommendItems",
}


def _operations(schema):
    for path, methods in schema["paths"].items():
        for method, op in methods.items():
            yield path, method, op


def _schema():
    return api.get_openapi_schema()


def test_schema_lists_every_operation_with_unique_operation_ids():
    schema = _schema()
    ids = [op["operationId"] for _, _, op in _operations(schema)]
    assert len(ids) == len(EXPECTED_OPERATION_IDS)
    assert len(ids) == len(set(ids))
    assert sorted(ids) == sorted(EXPECTED_OPERATION_IDS)


def test_every_operation_has_summary_tags_and_description():
    for path, method, op in _operations(_schema()):
        where = f"{method.upper()} {path}"
        assert op.get("summary"), where
        assert op.get("tags"), where
        assert op.get("description"), where


def test_tags_are_listed_in_order_and_cover_every_operation():
    schema = _schema()
    assert [tag["name"] for tag in schema["tags"]] == EXPECTED_TAGS
    used = {tag for _, _, op in _operations(schema) for tag in op["tags"]}
    assert used == set(EXPECTED_TAGS)


def test_ai_paths_are_documented_with_session_security():
    paths = _schema()["paths"]
    for path, operation_id in AI_PATHS.items():
        assert path in paths, path
        op = paths[path]["post"]
        assert op["operationId"] == operation_id
        assert op["tags"] == ["AI"]
        assert op["security"] == [{"OwnerSessionAuth": []}]


def test_generate_documents_sse_content_type():
    op = _schema()["paths"]["/api/v1/answers/{answer_id}/generate"]["post"]
    assert "text/event-stream" in op["responses"]["200"]["content"]


def test_every_ref_points_to_an_existing_component():
    schema = _schema()
    text = json.dumps(schema, ensure_ascii=False)
    refs = set(re.findall(r'"\$ref": "#/components/schemas/([^"]+)"', text))
    assert refs
    missing = refs - set(schema["components"]["schemas"])
    assert not missing, missing


SCHEMA_FILE = Path(settings.BASE_DIR).parents[1] / "docs" / "api" / "openapi.json"
REGENERATE = (
    "cd apps/api && uv run --env-file .env python manage.py export_openapi_schema --api intro.api.api "
    "--output ../../docs/api/openapi.json --indent 2 --sorted"
)


def test_checked_in_schema_matches_generated_schema():
    generated = json.loads(json.dumps(api.get_openapi_schema(), cls=NinjaJSONEncoder))
    stored = json.loads(SCHEMA_FILE.read_text(encoding="utf-8"))
    assert stored == generated, f"docs/api/openapi.json이 현재 명세와 다릅니다. 다시 만드세요: {REGENERATE}"


def test_docs_options_public_keeps_default_urls():
    assert docs_options("public") == {"docs_url": "/docs", "openapi_url": "/openapi.json"}


def test_docs_options_staff_wraps_both_urls_with_staff_decorator():
    options = docs_options("staff")
    assert options["docs_url"] == "/docs"
    assert options["openapi_url"] == "/openapi.json"
    assert options["docs_decorator"] is staff_member_required


def test_docs_options_off_removes_both_urls():
    assert docs_options("off") == {"docs_url": None, "openapi_url": None}


def test_docs_options_rejects_unknown_mode():
    with pytest.raises(ImproperlyConfigured):
        docs_options("everyone")


def test_staff_decorator_sends_anonymous_request_to_login():
    request = RequestFactory().get("/api/v1/docs")
    request.user = AnonymousUser()

    @staff_member_required
    def view(_request):
        return HttpResponse("docs")

    response = view(request)
    assert response.status_code == 302
    assert "login" in response["Location"]


@pytest.mark.skipif(settings.INTRO_API_DOCS != "public", reason="공개 모드에서만 보임")
def test_public_docs_pages_are_served(client, db):
    page = client.get("/api/v1/docs")
    assert page.status_code == 200
    assert b'data-api-csrf="true"' in page.content
    spec = client.get("/api/v1/openapi.json")
    assert spec.status_code == 200
    assert len(spec.json()["paths"]) == len(_schema()["paths"])


def test_allauth_spec_is_served_in_public_mode_when_pyyaml_is_installed(client, db):
    """개발 의존성 pyyaml이 있으면 로그인 API 명세(/_allauth/openapi.json)도 공개 모드에서 볼 수 있다."""
    pytest.importorskip("yaml")
    if not settings.HEADLESS_SERVE_SPECIFICATION:
        pytest.skip("INTRO_API_DOCS가 public이 아님")
    res = client.get("/_allauth/openapi.json")
    assert res.status_code == 200
    assert "/_allauth/browser/v1/auth/session" in res.json()["paths"]
