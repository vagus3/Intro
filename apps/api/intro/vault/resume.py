"""이력서 문서 검증과 AI 마스킹 목록.

웹이 저장하는 JSON(localStorage 값과 같은 모양)을 그대로 받는다.
키와 한도는 apps/web/src/lib/resume.ts(profileLimits)와 experiences.ts(maxEntries, maxLinks)와 맞춘다.
모든 모델은 extra="forbid"라서 모르는 키가 있으면 422로 막힌다.
"""

from __future__ import annotations

import re
from datetime import date
from typing import Any, Literal

from ninja.errors import HttpError
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from intro.security.crypto import SealError

from .models import ResumeDocument


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# --- 한국어 원본 (kind = "source") -----------------------------------------


class SourceLink(_Strict):
    id: str = Field(min_length=1, max_length=100)
    url: str = Field(max_length=2000)


class SourceEntry(_Strict):
    id: str = Field(min_length=1, max_length=100)
    kind: Literal["career", "project"]
    title: str = Field(default="", max_length=200)
    role: str = Field(default="", max_length=200)
    period: str = Field(default="", max_length=100)
    action: str = Field(default="", max_length=4000)
    result: str = Field(default="", max_length=4000)
    links: list[SourceLink] = Field(default_factory=list, max_length=20)


class SourceDocument(_Strict):
    body: str = Field(default="", max_length=20000)
    name: str = Field(default="", max_length=100)
    # 영문 이름은 성·이름 두 칸. nameEn(한 칸)은 예전 문서를 그대로 받으려고 남겨 둔다.
    # 웹이 읽을 때 두 칸으로 옮긴다.
    nameEn: str = Field(default="", max_length=100)
    nameEnGiven: str = Field(default="", max_length=60)
    nameEnFamily: str = Field(default="", max_length=60)
    kana: str = Field(default="", max_length=100)
    # 날짜 형식만 본다. 미래 날짜는 거부하지 않는다(필드 하나 때문에 저장 전체가 막히지 않게).
    birthDate: str = Field(default="", pattern=r"^(?:\d{4}-\d{2}-\d{2})?$", max_length=10)
    phone: str = Field(default="", max_length=40)
    email: str = Field(default="", max_length=254)
    postcode: str = Field(default="", max_length=10)
    region: str = Field(default="", max_length=60)
    city: str = Field(default="", max_length=60)
    addressDetail: str = Field(default="", max_length=200)
    school: str = Field(default="", max_length=200)
    major: str = Field(default="", max_length=200)
    motivation: str = Field(default="", max_length=4000)
    portfolio: str = Field(default="", max_length=2000)
    project: str = Field(default="", max_length=200)
    period: str = Field(default="", max_length=100)
    company: str = Field(default="", max_length=200)
    role: str = Field(default="", max_length=200)
    action: str = Field(default="", max_length=4000)
    result: str = Field(default="", max_length=4000)
    entries: list[SourceEntry] = Field(default_factory=list, max_length=100)

    @field_validator("birthDate")
    @classmethod
    def _birth_date_in_range(cls, value: str) -> str:
        if value:
            parsed = date.fromisoformat(value)  # 형식은 pattern이 이미 확인했다
            if parsed.year < 1900:
                raise ValueError("birthDate before 1900")
        return value


# --- 일본어판 (kind = "ja") -----------------------------------------------
# 번역 글이 원문보다 길 수 있어 한도를 원본보다 크게 잡는다.


class JaProfile(_Strict):
    body: str | None = Field(default=None, max_length=30000)
    motivation: str | None = Field(default=None, max_length=8000)
    school: str | None = Field(default=None, max_length=400)
    major: str | None = Field(default=None, max_length=400)
    name: str | None = Field(default=None, max_length=400)
    kana: str | None = Field(default=None, max_length=400)


class JaEntry(_Strict):
    title: str | None = Field(default=None, max_length=400)
    role: str | None = Field(default=None, max_length=400)
    period: str | None = Field(default=None, max_length=400)
    action: str | None = Field(default=None, max_length=8000)
    result: str | None = Field(default=None, max_length=8000)


_FINGERPRINT = re.compile(r"^[0-9a-f]{8}$")


class JaDocument(_Strict):
    profile: JaProfile = Field(default_factory=JaProfile)
    entries: dict[str, JaEntry] = Field(default_factory=dict)
    sources: dict[str, str] = Field(default_factory=dict)

    @field_validator("entries")
    @classmethod
    def _entries_ok(cls, value: dict[str, JaEntry]) -> dict[str, JaEntry]:
        if len(value) > 500 or any(not 1 <= len(key) <= 100 for key in value):
            raise ValueError("entries")
        return value

    @field_validator("sources")
    @classmethod
    def _sources_ok(cls, value: dict[str, str]) -> dict[str, str]:
        if len(value) > 5000:
            raise ValueError("sources")
        for key, fingerprint in value.items():
            if len(key) > 160 or not _FINGERPRINT.match(fingerprint):
                raise ValueError("sources")
        return value


# --- 영문판 (kind = "en") ------------------------------------------------
# 일본어판과 같은 모양이다. 이름은 번역하지 않고 원본의 영문 성·이름을 쓰므로 name·kana 칸이 없다.


class EnProfile(_Strict):
    body: str | None = Field(default=None, max_length=40000)
    motivation: str | None = Field(default=None, max_length=12000)
    school: str | None = Field(default=None, max_length=400)
    major: str | None = Field(default=None, max_length=400)


class EnDocument(JaDocument):
    profile: EnProfile = Field(default_factory=EnProfile)  # type: ignore[assignment]


_MODELS = {"source": SourceDocument, "ja": JaDocument, "en": EnDocument}


def clean_document(kind: str, data: dict[str, Any]) -> dict[str, Any]:
    """문서를 검증하고 저장할 모양으로 바꾼다. 실패하면 422(입력값은 메시지에 넣지 않는다)."""
    try:
        parsed = _MODELS[kind].model_validate(data)
    except ValidationError as exc:
        raise HttpError(422, "이력서 형식이 올바르지 않아요.") from exc
    if kind in ("ja", "en"):
        return parsed.model_dump(exclude_none=True)
    return parsed.model_dump()


# --- AI로 보내기 전에 가릴 값 ---------------------------------------------


def full_address(profile: dict[str, Any]) -> str:
    """시·도, 시·군·구, 상세 주소를 잇는다(우편번호는 넣지 않는다). 웹의 fullAddress와 같은 규칙."""
    parts = (profile.get(key) or "" for key in ("region", "city", "addressDetail"))
    return " ".join(part.strip() for part in parts if part and part.strip())


def birth_variants(iso: str) -> list[str]:
    """생년월일을 글에 나올 수 있는 여섯 가지 표기로 바꾼다. 형식이 아니면 빈 목록."""
    match = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", iso or "")
    if not match:
        return []
    year, month, day = match.group(1), int(match.group(2)), int(match.group(3))
    return [
        f"{year}-{month:02d}-{day:02d}",
        f"{year}.{month:02d}.{day:02d}",
        f"{year}/{month:02d}/{day:02d}",
        f"{year}{month:02d}{day:02d}",
        f"{year}년 {month}월 {day}일",
        f"{year}年{month}月{day}日",
    ]


def _open(user, kind: str) -> dict[str, Any] | None:
    doc = ResumeDocument.objects.for_owner(user).filter(kind=kind).first()
    if doc is None:
        return None
    try:
        data = doc.data
    except SealError:
        return None  # 키가 없거나 데이터가 바뀐 문서는 건너뛴다
    return data if isinstance(data, dict) else None


def known_pii(user) -> list[tuple[str, str]]:
    """사용자의 인적 사항 값과 라벨 목록. textrules.mask_pii의 known 인자로 넘긴다.

    호출하는 쪽은 owner_scope 안에서 불러야 한다. 지역·시 단독 값은 너무 흔해 넣지 않는다.
    """
    pairs: list[tuple[str, str]] = []
    seen: set[tuple[str, str]] = set()

    def add(label: str, value: Any) -> None:
        text = value.strip() if isinstance(value, str) else ""
        if len(text) < 2 or (label, text) in seen:
            return
        seen.add((label, text))
        pairs.append((label, text))

    source = _open(user, "source")
    if source:
        add("NAME", source.get("name"))
        add("NAME_EN", source.get("nameEn"))
        given = (
            (source.get("nameEnGiven") or "").strip() if isinstance(source.get("nameEnGiven"), str) else ""
        )
        family = (
            (source.get("nameEnFamily") or "").strip() if isinstance(source.get("nameEnFamily"), str) else ""
        )
        if given and family:
            add("NAME_EN", f"{given} {family}")
            add("NAME_EN", f"{family} {given}")
        # 성만 따로는 가리지 않는다(Lee·Park 같은 흔한 단어가 회사·제품 이름 안에서도 가려진다).
        add("NAME_EN", given)
        add("NAME_KANA", source.get("kana"))
        add("EMAIL", source.get("email"))
        add("PHONE", source.get("phone"))
        add("ADDRESS", full_address(source))
        add("ADDRESS", source.get("addressDetail"))
        for variant in birth_variants(source.get("birthDate") or ""):
            add("BIRTH", variant)
    ja = _open(user, "ja")
    if ja:
        profile = ja.get("profile") if isinstance(ja.get("profile"), dict) else {}
        add("NAME", profile.get("name"))
        add("NAME_KANA", profile.get("kana"))
    return pairs
