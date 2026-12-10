"""AI 생성 스트림: 개인정보가 LLM으로 나가지 않는지, 근거·분량 처리와 저장이 맞는지 검증."""

import json
import warnings

from asgiref.sync import async_to_sync
from django.test import AsyncClient

from intro.ai.providers import get_provider
from intro.applications.models import Answer, AnswerVersion
from intro.security.rls import owner_scope


def parse_sse(response) -> list[tuple[str, dict]]:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")  # 동기 테스트 클라이언트가 비동기 스트림을 소비할 때의 경고
        raw = b"".join(response).decode()
    events = []
    for block in raw.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.splitlines())
        events.append((lines["event"], json.loads(lines["data"])))
    return events


def _stream_generation(user, answer):
    """비동기 뷰는 같은 이벤트 루프에서 본문을 끝까지 읽어야 백그라운드 생성 작업이 끝난다."""
    client = AsyncClient()
    client.force_login(user)

    async def run():
        res = await client.post(
            f"/api/v1/answers/{answer.id}/generate", data="{}", content_type="application/json"
        )
        body = b"".join([chunk async for chunk in res.streaming_content])
        return res, body

    res, body = async_to_sync(run)()
    events = []
    for block in body.decode().strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.splitlines())
        events.append((lines["event"], json.loads(lines["data"])))
    return res, events


def test_generation_masks_pii_and_saves_ai_version(user, answer):
    res, events = _stream_generation(user, answer)
    assert res.status_code == 200
    assert res["Content-Type"].startswith("text/event-stream")

    kinds = [e for e, _ in events]
    assert kinds[0] == "delta" and kinds[-1] == "done"
    done = events[-1][1]

    # 1) LLM에는 이름·전화번호가 가려진 채로 전달
    sent = get_provider().requests[0]["user"]
    assert "김지원" not in sent and "010-1234-5678" not in sent
    assert "{{PHONE_1}}" in sent

    # 2) 사용자에게는 복원된 텍스트, 근거 표시는 분리
    assert "김지원" in done["text"] and "[E1]" not in done["text"]
    assert done["cited_experience_ids"] == [str(answer._experience_id)]

    # 3) 제한(120자) 초과분은 재요청으로 맞춤
    assert done["status"]["over"] is False

    # 4) 답변 본문은 그대로, AI 버전만 추가
    with owner_scope(user.pk):
        version = AnswerVersion.objects.get(pk=done["version_id"])
        assert version.source == "ai" and version.body == done["text"]
        assert Answer.objects.get(pk=answer.id).body is None


def test_generation_requires_login(answer, client):
    res = client.post(f"/api/v1/answers/{answer.id}/generate", data="{}", content_type="application/json")
    assert res.status_code == 401


def test_generation_hides_other_users_answers(other_user, client_for, answer):
    res = client_for(other_user).post(
        f"/api/v1/answers/{answer.id}/generate", data="{}", content_type="application/json"
    )
    assert res.status_code == 404


def test_generation_masks_saved_english_name_and_birth_date(user, answer):
    from intro.vault.models import Experience, ResumeDocument

    with owner_scope(user.pk):
        ResumeDocument(
            owner=user, kind="source", version=1, data={"nameEn": "Kim Jiwon", "birthDate": "1999-03-02"}
        ).save()
        Experience(
            owner=user, title="Kim Jiwon의 대시보드 프로젝트", star={"action": "1999.03.02 이후 개선"}
        ).save()
    res, events = _stream_generation(user, answer)
    assert res.status_code == 200
    sent = get_provider().requests[0]["user"]
    assert "Kim Jiwon" not in sent and "1999.03.02" not in sent
    assert "{{NAME_EN_1}}" in sent and "{{BIRTH_1}}" in sent


def test_generation_without_chosen_experiences_searches_for_ones_that_fit(user, answer):
    from intro.applications.models import Question
    from intro.audit.models import AuditEvent
    from intro.vault.models import Experience

    with owner_scope(user.pk):
        Question.objects.filter(pk=answer.question_id).update(prompt="협업 과정에서 갈등을 조율한 경험")
        for n in range(8):
            Experience(owner=user, title=f"자격증 {n}", star={"result": "취득"}).save()
        Experience(
            owner=user, title="교내 해커톤", star={"action": "갈등을 회의로 조율"}, tags=["협업"]
        ).save()
    _, events = _stream_generation(user, answer)
    sent = get_provider().requests[0]["user"]
    experiences = sent.split("<experiences>")[1]
    assert '<experience id="E1" title="교내 해커톤">' in experiences  # 맞는 경험이 맨 앞
    assert experiences.count("<experience ") == 3  # 상관없는 경험은 3개까지만 채운다
    meta = AuditEvent.objects.get(action="ai.generate").meta
    assert meta["retrieval"] == "keyword" and meta["candidates"] == 10 and meta["experiences"] == 3
