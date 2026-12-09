"""작업실 초안 스트림(/api/v1/ai/draft): 저장하지 않음, 개인정보 가림, 근거 ID, 검증, 한도·사용 기록."""

import json
import re

from asgiref.sync import async_to_sync
from django.test import AsyncClient, Client

from intro.ai.providers import get_provider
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
    too_many = [{"id": f"i{n}", "action": "행동"} for n in range(7)]
    assert post(client, body(items=too_many)).status_code == 400


def test_needs_login(db):
    assert post(Client(), body()).status_code == 401


def test_shares_the_ai_limit(user, settings):
    settings.INTRO_AI_RATE_LIMIT_PER_HOUR = 1
    assert stream(user, body())[0].status_code == 200
    res, _ = stream(user, body())
    assert res.status_code == 429 and json.loads(res.content)["code"] == "hourly_limit"
