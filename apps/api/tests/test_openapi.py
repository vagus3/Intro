"""OpenAPI 명세 검사: 작업 수, operationId, 태그, 공용 스키마 참조가 모두 맞는지 확인한다."""

import json
import re

from intro.api import api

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
]

EXPECTED_TAGS = ["계정", "이력서", "경험 보관함", "경험 카드", "지원서·답변", "AI", "푸시 알림"]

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


def test_schema_has_28_operations_with_unique_operation_ids():
    schema = _schema()
    ids = [op["operationId"] for _, _, op in _operations(schema)]
    assert len(ids) == 28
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
