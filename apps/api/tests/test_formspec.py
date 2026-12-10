"""사이트 양식 기준: 표 검사, 문항 유형 찾기(키워드 + 글자 조각), AI 프롬프트에 붙는 지식, 읽기 API."""

import copy
import json
import uuid
from pathlib import Path

import pytest
from asgiref.sync import async_to_sync
from django.test import AsyncClient, Client

from intro.ai.pipeline import ExperienceSnippet, GenerationContext, build_prompt
from intro.ai.providers import get_provider
from intro.applications.models import JobPosting
from intro.formspec import registry
from intro.formspec.context import knowledge_block
from intro.formspec.retrieve import match_question
from intro.security.rls import owner_scope

REPO = Path(registry.DATA_FILE).parents[4]
WEB_COPY = REPO / "apps" / "web" / "src" / "lib" / "site-forms.json"
WEB_CATALOG = REPO / "apps" / "web" / "public" / "bridge" / "job-sites.json"


def test_table_is_valid_and_covers_every_site_in_the_web_catalog():
    data = registry.load()
    ids = {site["id"] for site in data["sites"]}
    assert len(ids) == len(data["sites"]) == 13
    if WEB_CATALOG.exists():  # 웹 사이트 목록(확장도 씀)에 있는 사이트는 모두 기준이 있다
        assert {site["id"] for site in json.loads(WEB_CATALOG.read_text("utf-8"))} == ids
    # 확인한 사이트는 출처와 확인한 날이 있다
    for site in data["sites"]:
        if site["status"] == "verified":
            assert site["sources"] and site["checked"]


def test_web_uses_the_same_table():
    if not WEB_COPY.exists():
        pytest.skip("웹 코드가 없는 환경(이미지 안 테스트)")
    assert json.loads(WEB_COPY.read_text("utf-8")) == registry.load()


def test_validate_rejects_unsourced_claims_and_unknown_fields():
    broken = copy.deepcopy(registry.load())
    broken["sites"][0]["status"] = "verified"  # 출처 없이 '확인됨'
    broken["sites"][1]["fields"].append("blood_type")
    broken["sites"][2]["essay"]["newline"] = "cr"
    with pytest.raises(registry.RegistryError) as error:
        registry.validate(broken)
    message = str(error.value)
    assert "sources" in message and "blood_type" in message and "essay.newline" in message


def test_essay_rule_gives_textrules_arguments():
    assert registry.essay_rule("greenhouse") == {
        "rule": {"unit": "grapheme", "newline": "lf", "encoding": "utf8"},
        "basis": "with_spaces",
        "status": "assumed",
    }
    assert registry.essay_rule("company") is None


@pytest.mark.parametrize(
    ("question", "expected"),
    [
        ("지원 동기와 입사 후 목표를 쓰세요", {"motivation", "goals"}),
        ("지원하게 된 동기를 서술하시오", {"motivation"}),
        ("가장 어려웠던 기술 문제와 해결 과정", {"challenge"}),
        ("성격의 장단점을 쓰세요", {"strengths"}),
        ("志望動機を教えてください", {"motivation"}),
        ("学生時代に最も力を入れたことは何ですか", {"gakuchika"}),
        ("Why do you want to work at Acme?", {"motivation"}),
        ("Tell us about a time you resolved a conflict on a team", {"teamwork"}),
        ("Please attach your cover letter", {"cover_letter"}),
        ("자유 양식", set()),
    ],
)
def test_question_types_are_found_by_keyword_or_character_pieces(question, expected):
    assert {match.type_id for match in match_question(question)} == expected


def test_character_pieces_catch_inflected_japanese():
    # 별칭 "志望動機" 사이에 조사가 끼어도 글자 조각이 겹쳐 잡힌다
    found = match_question("貴社への志望の動機をお書きください")
    assert found and found[0].type_id == "motivation" and found[0].keyword is None


def test_knowledge_block_is_stable_and_marks_unverified_defaults():
    first = knowledge_block("saramin", "지원 동기를 쓰세요.")
    assert first == knowledge_block("saramin", "지원 동기를 쓰세요.")  # 같은 입력이면 같은 글(캐시)
    assert first.startswith("<form_knowledge>") and first.endswith("</form_knowledge>")
    assert '<site id="saramin" name="사람인" language="ko" status="assumed">' in first
    assert "분량 세기(확인 전): 공백 포함, 줄바꿈 1자" in first
    assert '<question_type id="motivation" name="지원 동기">' in first
    verified = knowledge_block("greenhouse", "Why do you want to join?")
    assert "(확인됨) LinkedIn 프로필은 기본 칸이 아니라" in verified
    assert knowledge_block(None, "자유 양식") == ""
    assert knowledge_block("company", "지원 동기") == knowledge_block(None, "지원 동기")


def test_prompt_puts_knowledge_first():
    ctx = GenerationContext(
        question="지원 동기",
        limit_max=500,
        limit_basis="with_spaces",
        rule={},
        company="한빛테크",
        role="웹 개발",
        experiences=[ExperienceSnippet(ref="E1", id=uuid.uuid4(), title="t", star={})],
        knowledge=knowledge_block("wanted", "지원 동기"),
    )
    system = build_prompt(ctx).system
    assert system.startswith("<form_knowledge>")
    assert "너는 한국어 자기소개서를 함께 다듬는 편집자다" in system.split("</form_knowledge>", 1)[1]


def test_read_api_needs_no_login(db):
    client = Client()
    res = client.get("/api/v1/forms/sites")
    assert res.status_code == 200
    data = res.json()
    assert len(data["sites"]) == 13 and data["fields"]["kana"]["ko"] == "이름 읽기(フリガナ)"
    one = client.get("/api/v1/forms/sites/greenhouse").json()
    assert one["required"] == ["first_name", "last_name", "email"]
    assert one["sources"][0]["url"].startswith("https://docs.greenhouse.io/")
    assert client.get("/api/v1/forms/sites/nope").status_code == 404


def _draft(user, posting):
    payload = {
        "posting": posting,
        "question": {"prompt": "지원 동기를 쓰세요.", "limit_max": 300, "limit_basis": "with_spaces"},
        "items": [
            {
                "id": "entry:a1",
                "title": "물류 대시보드 개선",
                "action": "가상 스크롤 적용",
                "result": "4.2초 → 1.6초",
            }
        ],
    }
    client = AsyncClient()
    client.force_login(user)

    async def run():
        res = await client.post("/api/v1/ai/draft", data=json.dumps(payload), content_type="application/json")
        b"".join([chunk async for chunk in res.streaming_content])
        return res

    assert async_to_sync(run)().status_code == 200
    return get_provider().requests[-1]["system"]


def test_draft_adds_site_rules_when_the_site_is_known(user):
    system = _draft(user, {"company": "한빛테크", "role": "프론트엔드", "site": "saramin"})
    assert system.startswith("<form_knowledge>") and 'site id="saramin"' in system
    assert '<question_type id="motivation"' in system
    # 모르는 사이트는 무시하고 문항 유형 안내만
    system = _draft(user, {"company": "한빛테크", "role": "프론트엔드", "site": "company"})
    assert "<site " not in system and '<question_type id="motivation"' in system


def test_saved_posting_generation_uses_the_posting_site(user, answer):
    with owner_scope(user.pk):
        JobPosting.objects.filter(pk=answer.question.posting_id).update(source="mynavi")
    client = AsyncClient()
    client.force_login(user)

    async def run():
        res = await client.post(
            f"/api/v1/answers/{answer.id}/generate", data="{}", content_type="application/json"
        )
        b"".join([chunk async for chunk in res.streaming_content])

    async_to_sync(run)()
    system = get_provider().requests[0]["system"]
    assert 'site id="mynavi"' in system and "엔트리" in system
