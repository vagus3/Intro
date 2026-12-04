"""AI 생성 스트림: 개인정보가 LLM으로 나가지 않는지, 근거·분량 처리와 저장이 맞는지 검증."""

import json
import warnings

import pytest

from intro.ai.providers import get_provider
from intro.applications.models import Answer, AnswerVersion, JobPosting, Question
from intro.security.rls import owner_scope
from intro.vault.models import Experience, Profile


def parse_sse(response) -> list[tuple[str, dict]]:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")  # 동기 테스트 클라이언트가 비동기 스트림을 소비할 때의 경고
        raw = b"".join(response).decode()
    events = []
    for block in raw.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.splitlines())
        events.append((lines["event"], json.loads(lines["data"])))
    return events


@pytest.fixture
def answer(user):
    with owner_scope(user.pk):
        Profile(owner=user, data={"name": "김지원", "phone": "010-1234-5678"}).save()
        exp = Experience(
            owner=user,
            title="물류 대시보드 개선",
            star={
                "situation": "팀장 김지원으로 참여. 담당자 연락처 010-1234-5678로 문의가 몰림",
                "result": "문의 40% 감소",
            },
        )
        exp.save()
        posting = JobPosting(owner=user, company="한빛테크", role="웹 개발")
        posting.save()
        q = Question.objects.create(owner=user, posting=posting, prompt="지원 동기", limit_max=120)
        ans = Answer.objects.create(owner=user, question=q)
    ans._experience_id = exp.id
    return ans


def test_generation_masks_pii_and_saves_ai_version(user, client_for, answer):
    res = client_for(user).post(
        f"/api/v1/answers/{answer.id}/generate", data="{}", content_type="application/json"
    )
    assert res.status_code == 200
    assert res["Content-Type"].startswith("text/event-stream")
    events = parse_sse(res)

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
