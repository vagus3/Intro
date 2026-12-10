"""휴대폰 본인확인(처음 결제·체험 시작 전 한 번).

- 저장하는 것: 확인 시각, 출생 연도, CI의 HMAC-SHA256 해시(비밀값 INTRO_IDENTITY_PEPPER).
  이름·번호·CI 원문은 남기지 않는다.
- 제공자
  - fake: 개발·테스트용. txId를 바로 확인된 것으로 처리한다(출생 연도는 txId에 'minor'가 있으면 미성년자).
  - toss_cert: 토스인증 표준창 방식. 이용 계약과 클라이언트 자격 증명이 있어야 켤 수 있다.
    표준창 방식은 우리 서버가 이름·번호를 보내지 않고, 결과 조회에서 CI·생년월일만 받는다(세션 키 암호화).
    계약 전이라 결과 복호화(AES-GCM 세션 키)는 TossCertProvider.result()에 표시한 자리에서 마무리한다.
- off: 본인확인을 요구하지 않는다(결제는 막지 않고, 체험은 열지 않는다).
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
from dataclasses import dataclass
from datetime import date
from functools import lru_cache
from typing import Protocol

import httpx
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured


class IdentityError(Exception):
    def __init__(self, code: str, message: str = "") -> None:
        super().__init__(message or code)
        self.code = code
        self.message = message


@dataclass
class Started:
    tx_id: str
    auth_url: str  # 새 창으로 열 표준창 주소(가짜는 빈 값)


@dataclass
class Verified:
    ci: str
    birth_date: date


class IdentityProvider(Protocol):
    name: str

    def start(self) -> Started: ...
    def result(self, tx_id: str) -> Verified: ...


class FakeIdentity:
    name = "fake"

    def start(self) -> Started:
        return Started(tx_id=f"fake-{secrets.token_hex(8)}", auth_url="")

    def result(self, tx_id: str) -> Verified:
        if not tx_id.startswith("fake-"):
            raise IdentityError("not_found", "본인확인 요청을 찾지 못했어요.")
        if "fail" in tx_id:
            raise IdentityError("failed", "본인확인을 마치지 못했어요.")
        birth = date(2010, 5, 1) if "minor" in tx_id else date(1999, 3, 2)
        # 같은 사람을 흉내 내려면 txId 끝에 '-person-<이름>'을 붙인다(체험 중복 테스트).
        person = tx_id.split("-person-", 1)[1] if "-person-" in tx_id else tx_id
        return Verified(ci=f"FAKECI-{person}", birth_date=birth)


class TossCertProvider:
    """토스인증 본인확인(표준창). https://toss.im/tosscert/docs/guides/integration/user

    엔드포인트·필드 이름은 공개 문서 기준이다. 이용 계약 후 테스트 자격 증명으로 실서버에서 확인하고 고친다.
    """

    name = "toss_cert"
    TOKEN_URL = "https://oauth2.cert.toss.im/token"  # noqa: S105 - 비밀값이 아니라 주소
    API_BASE = "https://cert.toss.im"

    def __init__(
        self, client_id: str, client_secret: str, transport: httpx.BaseTransport | None = None
    ) -> None:
        self.client_id = client_id
        self.client_secret = client_secret
        self.transport = transport

    def _token(self) -> str:
        with httpx.Client(timeout=10.0, transport=self.transport) as client:
            response = client.post(
                self.TOKEN_URL,
                data={
                    "grant_type": "client_credentials",
                    "client_id": self.client_id,
                    "client_secret": self.client_secret,
                    "scope": "ca",
                },
            )
        if response.status_code >= 400:
            raise IdentityError("token", "본인확인 서버 인증에 실패했어요.")
        return response.json()["access_token"]

    def start(self) -> Started:
        token = self._token()
        with httpx.Client(base_url=self.API_BASE, timeout=10.0, transport=self.transport) as client:
            response = client.post(
                "/api/v2/sign/user/auth/id/request",
                json={"requestType": "USER_NONE"},
                headers={"Authorization": f"Bearer {token}"},
            )
        if response.status_code >= 400:
            raise IdentityError("start", "본인확인을 시작하지 못했어요.")
        body = response.json().get("success") or {}
        return Started(tx_id=str(body.get("txId") or ""), auth_url=str(body.get("authUrl") or ""))

    def result(self, tx_id: str) -> Verified:  # pragma: no cover - 계약 후 실서버로 검증
        # 결과 조회는 세션 키(AES-GCM)로 암호화된 CI·생년월일을 돌려준다.
        # 토스인증이 제공하는 암복호화 SDK의 세션 키 생성·복호화를 여기서 쓴다(계약 시 받는 공개키 필요).
        raise IdentityError("not_configured", "토스인증 결과 복호화는 계약 후 연결합니다.")


def provider_name() -> str:
    return (settings.INTRO_IDENTITY_PROVIDER or "off").lower()


def required() -> bool:
    return provider_name() != "off"


@lru_cache(maxsize=1)
def get_identity() -> IdentityProvider:
    kind = provider_name()
    if kind == "fake":
        if not (settings.DEBUG or getattr(settings, "TESTING", False)):
            raise ImproperlyConfigured("가짜 본인확인은 개발·테스트에서만 켤 수 있어요.")
        return FakeIdentity()
    if kind == "toss_cert":
        if not (settings.INTRO_TOSS_CERT_CLIENT_ID and settings.INTRO_TOSS_CERT_CLIENT_SECRET):
            raise ImproperlyConfigured(
                "INTRO_TOSS_CERT_CLIENT_ID와 INTRO_TOSS_CERT_CLIENT_SECRET을 설정하세요."
            )
        return TossCertProvider(settings.INTRO_TOSS_CERT_CLIENT_ID, settings.INTRO_TOSS_CERT_CLIENT_SECRET)
    raise ImproperlyConfigured("본인확인이 꺼져 있어요(INTRO_IDENTITY_PROVIDER=off).")


def ci_hash(ci: str) -> str:
    pepper = (settings.INTRO_IDENTITY_PEPPER or settings.SECRET_KEY).encode()
    return hmac.new(pepper, ci.encode(), hashlib.sha256).hexdigest()


def age_on(birth: date, today: date) -> int:
    return today.year - birth.year - ((today.month, today.day) < (birth.month, birth.day))
