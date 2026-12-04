"""사용자별 봉투 암호화.

암호문 형식(버전 1): b"\\x01" | nonce(12) | AES-256-GCM(평문, AAD)
AAD(추가 인증 데이터)에 "모델·필드·소유자·행 ID"를 넣어, 암호문을 다른 행이나 다른 사용자에게
옮겨 붙이는 공격(ciphertext swapping)을 막는다.

사용자마다 DEK가 따로 있으므로 무작위 96비트 nonce의 키당 사용 한도(약 2^32회)에 사실상 닿지 않는다.
"""

from __future__ import annotations

import os
import threading
import time
from dataclasses import dataclass
from uuid import UUID

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from .keys import KeyProvider, get_key_provider, new_dek

VERSION = b"\x01"
NONCE_LEN = 12


class SealError(Exception):
    """복호화 실패(키 파기됨, 위·변조, 다른 행에 붙은 암호문 등)."""


def encrypt(dek: bytes, plaintext: str, aad: bytes) -> bytes:
    nonce = os.urandom(NONCE_LEN)
    return VERSION + nonce + AESGCM(dek).encrypt(nonce, plaintext.encode("utf-8"), aad)


def decrypt(dek: bytes, blob: bytes, aad: bytes) -> str:
    if not blob or blob[:1] != VERSION:
        raise SealError("지원하지 않는 암호문 형식입니다.")
    nonce, body = blob[1 : 1 + NONCE_LEN], blob[1 + NONCE_LEN :]
    try:
        return AESGCM(dek).decrypt(nonce, body, aad).decode("utf-8")
    except InvalidTag as exc:
        raise SealError("복호화 실패: 키가 다르거나 데이터가 변조되었습니다.") from exc


@dataclass
class _CachedKey:
    dek: bytes
    expires_at: float


def _context(user_id: UUID) -> dict[str, str]:
    return {"purpose": "intro-user-dek", "user_id": str(user_id)}


class Vault:
    """사용자 DEK 관리 + 봉인/개봉.

    KMS 왕복을 줄이려고 평문 DEK를 짧게(기본 5분) 프로세스 메모리에 캐시한다.
    캐시 시간은 보안(메모리 노출 창)과 비용·지연 사이의 트레이드오프다.
    """

    def __init__(self) -> None:
        self._cache: dict[UUID, _CachedKey] = {}
        self._lock = threading.Lock()

    def _dek_for(self, user_id: UUID, *, create: bool) -> bytes:
        now = time.monotonic()
        with self._lock:
            cached = self._cache.get(user_id)
            if cached and cached.expires_at > now:
                return cached.dek

        from .models import UserKey

        provider = get_key_provider()
        context = _context(user_id)
        row = UserKey.objects.filter(user_id=user_id).first()
        if row is not None:
            dek = provider.unwrap(bytes(row.wrapped_dek), context=context)
        elif not create:
            raise SealError("사용자 키가 없습니다(파기되었거나 생성 전).")
        else:
            dek = new_dek()
            try:
                with transaction.atomic():
                    UserKey.objects.create(
                        user_id=user_id,
                        wrapped_dek=provider.wrap(dek, context=context),
                        kek_id=provider.kek_id,
                    )
            except IntegrityError:
                # 동시에 다른 요청이 먼저 키를 만든 경우 그 키를 쓴다
                row = UserKey.objects.get(user_id=user_id)
                dek = provider.unwrap(bytes(row.wrapped_dek), context=context)

        with self._lock:
            self._cache[user_id] = _CachedKey(dek, now + settings.INTRO_DEK_CACHE_SECONDS)
        return dek

    def seal(self, user_id: UUID, plaintext: str, aad: bytes) -> bytes:
        return encrypt(self._dek_for(user_id, create=True), plaintext, aad)

    def open(self, user_id: UUID, blob: bytes, aad: bytes) -> str:
        return decrypt(self._dek_for(user_id, create=False), blob, aad)

    def shred(self, user_id: UUID) -> None:
        """사용자 키 파기. 이후 해당 사용자의 모든 봉인 데이터는 복호화할 수 없다."""
        from .models import UserKey

        UserKey.objects.filter(user_id=user_id).delete()
        self.forget(user_id)

    def forget(self, user_id: UUID | None = None) -> None:
        with self._lock:
            if user_id is None:
                self._cache.clear()
            else:
                self._cache.pop(user_id, None)

    def rewrap_all(self, new_provider: KeyProvider) -> int:
        """KEK 교체(예: 다른 KMS 키로 이전). DEK만 다시 감싸므로 데이터 재암호화가 필요 없다."""
        from .models import UserKey

        old = get_key_provider()
        count = 0
        with transaction.atomic():
            for row in UserKey.objects.select_for_update().iterator():
                context = _context(row.user_id)
                dek = old.unwrap(bytes(row.wrapped_dek), context=context)
                row.wrapped_dek = new_provider.wrap(dek, context=context)
                row.kek_id = new_provider.kek_id
                row.rotated_at = timezone.now()
                row.save(update_fields=["wrapped_dek", "kek_id", "rotated_at"])
                count += 1
        self.forget()
        return count


vault = Vault()
