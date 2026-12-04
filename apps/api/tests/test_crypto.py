"""봉투 암호화 검증. PostgreSQL에서는 RLS가 켜져 있으므로 데이터 접근을 owner_scope로 감싼다."""

import base64

import pytest

from intro.security import keys
from intro.security.crypto import SealError, vault
from intro.security.keys import LocalKeyProvider
from intro.security.rls import owner_scope
from intro.vault.models import Experience


def _exp(owner, title="교내 해커톤 우승"):
    with owner_scope(owner.pk):
        exp = Experience(owner=owner, title=title, star={"situation": "팀원 4명", "result": "1위"})
        exp.save()
    return exp


def _raw(owner, pk) -> bytes:
    with owner_scope(owner.pk):
        return bytes(Experience.objects.values_list("title_ct", flat=True).get(pk=pk))


def _title(owner, pk) -> str:
    with owner_scope(owner.pk):
        return Experience.objects.get(pk=pk).title


def test_db_stores_only_ciphertext(user):
    exp = _exp(user)
    assert "해커톤".encode() not in _raw(user, exp.pk)
    assert _title(user, exp.pk) == "교내 해커톤 우승"
    with owner_scope(user.pk):
        assert Experience.objects.get(pk=exp.pk).star["result"] == "1위"


def test_ciphertext_cannot_be_moved_to_another_row(user):
    a, b = _exp(user, "A"), _exp(user, "B")
    with owner_scope(user.pk):
        Experience.objects.filter(pk=b.pk).update(title_ct=_raw(user, a.pk))
    with pytest.raises(SealError):
        _title(user, b.pk)


def test_ciphertext_cannot_be_opened_as_another_user(user, other_user):
    mine, theirs = _exp(user, "내 경험"), _exp(other_user, "남의 경험")
    stolen = _raw(user, mine.pk)
    with owner_scope(other_user.pk):
        Experience.objects.filter(pk=theirs.pk).update(title_ct=stolen)
    with pytest.raises(SealError):
        _title(other_user, theirs.pk)


def test_shred_makes_all_data_unreadable(user):
    exp = _exp(user)
    vault.shred(user.pk)
    with pytest.raises(SealError):
        _title(user, exp.pk)


def test_rewrap_to_new_kek_keeps_data_readable(user, settings):
    exp = _exp(user)
    new_kek = base64.b64encode(b"\x02" * 32).decode()
    assert vault.rewrap_all(LocalKeyProvider(new_kek, kek_id="local:v2")) == 1

    settings.INTRO_LOCAL_KEK = new_kek
    keys.get_key_provider.cache_clear()
    vault.forget()
    try:
        assert _title(user, exp.pk) == "교내 해커톤 우승"
    finally:
        keys.get_key_provider.cache_clear()
