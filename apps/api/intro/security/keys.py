"""키 암호화 키(KEK) 제공자.

봉투 암호화(envelope encryption):
    평문 데이터 --(DEK, AES-256-GCM)--> 암호문         ← DB 컬럼
    DEK        --(KEK, KMS/HSM)------> wrapped DEK    ← security.UserKey
KEK는 KMS 밖으로 나오지 않는다(운영). 개발 환경에서만 환경변수의 로컬 키를 쓴다.
"""

from __future__ import annotations

import base64
import json
import os
from functools import lru_cache
from typing import Protocol

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured


def _context_bytes(context: dict[str, str]) -> bytes:
    return json.dumps(context, sort_keys=True, separators=(",", ":")).encode()


class KeyProvider(Protocol):
    kek_id: str

    def wrap(self, dek: bytes, *, context: dict[str, str]) -> bytes: ...

    def unwrap(self, wrapped: bytes, *, context: dict[str, str]) -> bytes: ...


class LocalKeyProvider:
    """개발·테스트 전용. KEK를 환경변수에서 읽는다. 운영에서 사용 금지."""

    def __init__(self, kek_b64: str, kek_id: str = "local:v1") -> None:
        try:
            kek = base64.b64decode(kek_b64, validate=True)
        except ValueError as exc:
            raise ImproperlyConfigured("INTRO_LOCAL_KEK는 base64 문자열이어야 합니다.") from exc
        if len(kek) != 32:
            raise ImproperlyConfigured("INTRO_LOCAL_KEK는 32바이트(256비트)여야 합니다.")
        self._aead = AESGCM(kek)
        self.kek_id = kek_id

    def wrap(self, dek: bytes, *, context: dict[str, str]) -> bytes:
        nonce = os.urandom(12)
        return nonce + self._aead.encrypt(nonce, dek, _context_bytes(context))

    def unwrap(self, wrapped: bytes, *, context: dict[str, str]) -> bytes:
        nonce, body = wrapped[:12], wrapped[12:]
        return self._aead.decrypt(nonce, body, _context_bytes(context))


class AwsKmsKeyProvider:
    """운영용. AWS KMS 대칭 키로 DEK를 감싸고 푼다.

    EncryptionContext에 user_id를 넣으므로, 다른 사용자의 wrapped DEK를 바꿔 넣으면 복호화가 실패한다.
    모든 Decrypt 호출이 CloudTrail에 남아 "언제 어떤 사용자 키를 풀었는지" 추적할 수 있다.
    """

    def __init__(self, key_id: str) -> None:
        import boto3  # 선택 의존성: uv sync --extra aws

        self._kms = boto3.client("kms")
        self._key_id = key_id
        self.kek_id = f"aws-kms:{key_id}"

    def wrap(self, dek: bytes, *, context: dict[str, str]) -> bytes:
        res = self._kms.encrypt(KeyId=self._key_id, Plaintext=dek, EncryptionContext=context)
        return res["CiphertextBlob"]

    def unwrap(self, wrapped: bytes, *, context: dict[str, str]) -> bytes:
        res = self._kms.decrypt(CiphertextBlob=wrapped, KeyId=self._key_id, EncryptionContext=context)
        return res["Plaintext"]


def new_dek() -> bytes:
    return AESGCM.generate_key(bit_length=256)


@lru_cache(maxsize=1)
def get_key_provider() -> KeyProvider:
    kind = settings.INTRO_KEY_PROVIDER
    if kind == "local":
        if not settings.INTRO_LOCAL_KEK:
            raise ImproperlyConfigured(
                "INTRO_LOCAL_KEK가 없습니다. `python manage.py genkek`로 만들어 .env에 넣으세요."
            )
        if not settings.INTRO_ALLOW_LOCAL_KEK:
            raise ImproperlyConfigured("local 키 제공자는 개발·테스트 환경에서만 허용됩니다.")
        return LocalKeyProvider(settings.INTRO_LOCAL_KEK)
    if kind == "aws-kms":
        if not settings.INTRO_AWS_KMS_KEY_ID:
            raise ImproperlyConfigured("INTRO_AWS_KMS_KEY_ID가 필요합니다.")
        return AwsKmsKeyProvider(settings.INTRO_AWS_KMS_KEY_ID)
    raise ImproperlyConfigured(f"알 수 없는 INTRO_KEY_PROVIDER: {kind}")
