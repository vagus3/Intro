import pytest
from django.test import Client

from intro.accounts.models import User
from intro.ai.providers import get_provider
from intro.security.crypto import vault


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
