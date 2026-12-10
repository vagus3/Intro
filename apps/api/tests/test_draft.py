"""작업실 초안 스트림(/api/v1/ai/draft): 저장하지 않음, 개인정보 가림, 근거 ID, 검증, 한도·사용 기록."""

import json
import re

from asgiref.sync import async_to_sync
from django.test import AsyncClient, Client

from intro.ai.providers import get_provider
from intro.ai.retrieval import CACHE
from intro.applications.models import AnswerVersion
from intro.audit.models import AuditEvent
from intro.billing.models import UsageEvent
from intro.security.rls import owner_scope

URL = "/api/v1/ai/draft"


def body(**overrides):
    base = {
        "posting": {"company": "한빛테크", "role": "프론트엔드"},
        "question": {"prompt": "지원 동기를 쓰세요.", "limit_max": 300, "limit_basis": "with_spaces"},
        "items": [
            {
                "id": "entry:a1",
                "title": "물류 대시보드 개선",
                "action": "가상 스크롤 적용",
                "result": "4.2초 → 1.6초",
            },
            {
                "id": "item:b2",
                "title": "교내 해커톤",
                "situation": "김지원 팀장, 010-1234-5678로 연락",
                "result": "우승",
            },
        ],
        "name": "김지원",
    }
    base.update(overrides)
    return base


def post(client, payload):
    return client.post(URL, data=json.dumps(payload), content_type="application/json")


def stream(user, payload) -> tuple[object, list[tuple[str, dict]]]:
    """비동기 뷰의 스트림은 같은 이벤트 루프에서 끝까지 읽는다."""
    client = AsyncClient()
    client.force_login(user)

    async def run():
        res = await client.post(URL, data=json.dumps(payload), content_type="application/json")
        if not res.streaming:
            return res, b""
        return res, b"".join([chunk async for chunk in res.streaming_content])

    res, raw = async_to_sync(run)()
    found = [
        (m.group(1), json.loads(m.group(2)))
        for m in re.finditer(r"event: (\w+)\ndata: (.*)\n\n", raw.decode())
    ]
    return res, found


def test_streams_a_draft_cites_items_and_saves_nothing(user):
    res, got = stream(user, body())
    assert res.status_code == 200 and res["Content-Type"].startswith("text/event-stream")
    assert got[0][0] == "delta" and got[-1][0] == "done"
    done = got[-1][1]
    assert set(done["cited_item_ids"]) == {"entry:a1", "item:b2"}
    assert done["counts"]["chars_with_spaces"] == len(done["text"])
    assert done["provider"] == "fake"
    with owner_scope(user.pk):
        assert not AnswerVersion.objects.exists()  # 저장하지 않는다
        assert list(UsageEvent.objects.values_list("task", "status")) == [("draft", "ok")]
    meta = AuditEvent.objects.get(action="ai.draft").meta
    assert meta["items"] == 2 and "김지원" not in json.dumps(meta, ensure_ascii=False)


def test_personal_details_are_masked_before_the_model_and_restored(user):
    _, got = stream(user, body())
    sent = get_provider().requests[-1]["user"]
    assert "김지원" not in sent and "010-1234-5678" not in sent
    assert "<posting>" in sent and "지원 동기를 쓰세요." in sent
    assert "김지원" in got[-1][1]["text"]  # 가린 이름은 결과에서 되돌린다


def test_rejects_bad_requests(user, client_for):
    client = client_for(user)
    assert post(client, body(items=[])).status_code == 400
    assert post(client, body(items=[{"id": "x", "title": "빈 경험"}])).status_code == 400
    assert post(client, body(question={"prompt": ""})).status_code == 400
    assert post(client, body(question={"prompt": "문항", "limit_basis": "lines"})).status_code == 400
    too_many = [{"id": f"i{n}", "action": "행동"} for n in range(31)]
    assert post(client, body(items=too_many)).status_code == 400
    twice = [{"id": "same", "action": "행동"}, {"id": "same", "action": "다른 행동"}]
    assert post(client, body(items=twice)).status_code == 400
    many_talent = {"company": "한빛", "role": "웹", "talent": [f"인재상 {n}" for n in range(13)]}
    assert post(client, body(posting=many_talent)).status_code == 400
    assert post(client, body(posting={"company": "한빛", "required": "React"})).status_code == 400
    assert post(client, body(avoid_item_ids="entry:a1")).status_code == 400
    tagged = [{"id": "t", "action": "행동", "tags": [f"태그{n}" for n in range(11)]}]
    assert post(client, body(items=tagged)).status_code == 400


def test_needs_login(db):
    assert post(Client(), body()).status_code == 401


def test_shares_the_ai_limit(user, settings):
    settings.INTRO_AI_RATE_LIMIT_PER_HOUR = 1
    assert stream(user, body())[0].status_code == 200
    res, _ = stream(user, body())
    assert res.status_code == 429 and json.loads(res.content)["code"] == "hourly_limit"


def candidates():
    """후보 8개: 협업 이야기 2개와 기술 이야기 1개, 나머지는 문항과 상관없는 경험."""
    rows = [
        {"id": "c:cafe", "title": "카페 아르바이트", "action": "손님 응대와 재고 정리"},
        {
            "id": "c:hack",
            "title": "교내 해커톤",
            "action": "기획 방향이 달라 생긴 갈등을 회의로 조율하고 역할을 나눔",
        },
        {"id": "c:perf", "title": "대시보드 성능 개선", "action": "React 가상 스크롤로 4.2초를 1.6초로"},
        {
            "id": "c:club",
            "title": "동아리 회장",
            "action": "팀원들과 협업해 행사 운영, 의견이 다를 때 합의 규칙을 만듦",
        },
    ]
    rows += [{"id": f"c:etc{n}", "title": f"기타 경험 {n}", "result": "자격증 취득"} for n in range(4)]
    return rows


def teamwork(**overrides):
    return body(
        posting={
            "company": "한빛테크",
            "role": "프론트엔드",
            "talent": ["동료와 기준을 맞추며 협업하는 사람"],
            "required": ["React"],
            "preferred": ["접근성"],
        },
        question={"prompt": "협업 과정에서 갈등을 조율한 경험을 쓰세요.", "limit_max": 300},
        items=candidates(),
        **overrides,
    )


def test_picks_experiences_that_fit_the_question_and_sends_only_those(user):
    _, got = stream(user, teamwork())
    done = got[-1][1]
    assert done["retrieval"] == "keyword"
    used = done["used_item_ids"]
    assert used[:2] == ["c:hack", "c:club"] or used[:2] == ["c:club", "c:hack"]
    assert "c:cafe" not in used and not any(item.startswith("c:etc") for item in used)
    reasons = {row["id"]: row["reasons"] for row in done["evidence"]}
    assert "갈등" in reasons["c:hack"] and "협업" in reasons["c:club"]
    sent = get_provider().requests[-1]["user"]
    assert "교내 해커톤" in sent and "카페 아르바이트" not in sent  # 고른 경험만 모델에 보낸다
    assert set(done["cited_item_ids"]) <= set(used)


def test_puts_talent_and_skills_in_the_posting_block(user):
    stream(user, teamwork())
    request = get_provider().requests[-1]
    posting = request["user"].split("</posting>")[0]
    assert "<talent>동료와 기준을 맞추며 협업하는 사람</talent>" in posting
    assert 'required="React"' in posting and 'preferred="접근성"' in posting
    assert "인재상 문구를 그대로 옮기거나" in request["system"]
    assert "협업·갈등" in request["system"]  # 문항 유형 안내(CAG)도 함께 붙는다


def test_avoid_item_ids_moves_used_stories_down(user):
    _, got = stream(user, teamwork(avoid_item_ids=["c:hack"]))
    used = got[-1][1]["used_item_ids"]
    assert used[0] == "c:club" and used.index("c:hack") > 0


def test_usage_and_audit_record_what_was_sent_without_text(user):
    stream(user, teamwork())
    with owner_scope(user.pk):
        usage = UsageEvent.objects.get()
    sent_items = 3  # 협업 2개 + 기술 1개(필수 기술 React)
    meta = AuditEvent.objects.get(action="ai.draft").meta
    assert meta["items"] == sent_items and meta["candidates"] == 8 and meta["retrieval"] == "keyword"
    assert meta["chars"] == usage.chars_in  # 검색 뒤 실제로 보낸 글자 수로 고친다
    assert "해커톤" not in json.dumps(meta, ensure_ascii=False)


def test_semantic_search_uses_masked_text_when_configured(user, settings, monkeypatch):
    settings.INTRO_EMBED_URL = "http://embed.test/v1"
    CACHE.clear()
    seen: list[str] = []

    def fake_embed(self, texts):
        seen.extend(texts)
        return [[1.0, 0.0] if "해커톤" in text else [0.0, 1.0] for text in texts]

    monkeypatch.setattr("intro.ai.retrieval.OpenAICompatibleEmbedder.embed", fake_embed)
    payload = teamwork()
    payload["items"][1]["action"] += " 김지원이 정리, 010-1234-5678"
    _, got = stream(user, payload)
    assert got[-1][1]["retrieval"] == "hybrid"
    assert seen and all("김지원" not in text and "010-1234-5678" not in text for text in seen)


def test_tags_help_search_but_are_not_sent_to_the_model(user):
    payload = teamwork()
    payload["items"][0]["tags"] = ["조율왕"]  # 카페 아르바이트: 글에는 없고 태그에만 있는 낱말
    payload["question"]["prompt"] = "조율왕이라고 불린 경험"
    _, got = stream(user, payload)
    assert got[-1][1]["used_item_ids"][0] == "c:cafe"
    assert "조율왕" not in get_provider().requests[-1]["user"].split("<experiences>")[1]
