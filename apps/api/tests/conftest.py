import pytest
from django.test import Client

from intro.accounts.models import User
from intro.ai.providers import get_provider
from intro.applications.models import Answer, JobPosting, Question
from intro.security.crypto import vault
from intro.security.rls import owner_scope
from intro.vault.models import Experience, Profile


@pytest.fixture(autouse=True)
def _reset_state():
    vault.forget()
    provider = get_provider()
    if hasattr(provider, "requests"):
        provider.requests.clear()
    yield


@pytest.fixture
def user(db):
    return User.objects.create_user("jiwon@example.com")


@pytest.fixture
def other_user(db):
    return User.objects.create_user("other@example.com")


@pytest.fixture
def client_for():
    def make(u: User) -> Client:
        c = Client()
        c.force_login(u)
        return c

    return make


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
