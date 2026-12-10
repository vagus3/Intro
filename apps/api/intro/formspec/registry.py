"""사이트 양식 기준 표(site_forms.json).

AI가 채용 사이트에 들어가 보지 않아도 양식을 알 수 있게, 사이트마다 지원 방식·이름 칸·항목·분량 세는
기본값·메모를 구조화해 둔다. 값마다 status가 있다.
- verified: 공식 문서로 확인함(sources, checked 필수).
- assumed: 확인 전 기본값. 화면·공고·문항에 적힌 기준이 있으면 언제나 그쪽이 이긴다.
같은 파일을 웹(apps/web/src/lib/site-forms.json)도 쓰며, 두 파일이 같은지는 테스트가 확인한다.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

DATA_FILE = Path(__file__).with_name("site_forms.json")

STATUSES = ("verified", "assumed")
FLOWS = ("board", "mixed", "ats")
NAMES = ("full", "first_last", "family_given")
LANGUAGES = ("ko", "ja", "en")
BASES = ("with_spaces", "without_spaces", "bytes", "words")
UNITS = ("grapheme", "code_point", "utf16")
NEWLINES = ("lf", "crlf")
ENCODINGS = ("utf8", "cp949", "shift_jis")


class RegistryError(ValueError):
    """표가 규칙에 맞지 않음(배포 전 테스트에서 잡는다)."""


def validate(data: dict) -> None:
    """표 전체를 검사한다. 문제가 있으면 모아서 RegistryError로 알린다."""
    problems: list[str] = []
    vocabulary = data.get("fields") or {}
    for key, label in vocabulary.items():
        if not (isinstance(label, dict) and label.get("ko") and label.get("en")):
            problems.append(f"fields.{key}: ko·en 이름이 필요해요")
    seen: set[str] = set()
    for site in data.get("sites") or []:
        sid = site.get("id") or "?"
        if sid in seen:
            problems.append(f"{sid}: 같은 id가 두 번 있어요")
        seen.add(sid)
        if not site.get("title"):
            problems.append(f"{sid}: title이 없어요")
        for key, allowed in (("flow", FLOWS), ("language", LANGUAGES), ("name", NAMES), ("status", STATUSES)):
            if site.get(key) not in allowed:
                problems.append(f"{sid}.{key}: {site.get(key)!r}는 {allowed} 중 하나여야 해요")
        fields = site.get("fields") or []
        if not fields:
            problems.append(f"{sid}: fields가 비어 있어요")
        for key in fields:
            if key not in vocabulary:
                problems.append(f"{sid}: 모르는 항목 {key!r}")
        for group in ("verified_fields", "required"):
            for key in site.get(group) or []:
                if key not in fields:
                    problems.append(f"{sid}.{group}: {key!r}가 fields에 없어요")
        essay = site.get("essay") or {}
        essay_keys = (
            ("basis", BASES),
            ("unit", UNITS),
            ("newline", NEWLINES),
            ("encoding", ENCODINGS),
            ("status", STATUSES),
        )
        for key, allowed in essay_keys:
            if essay.get(key) not in allowed:
                problems.append(f"{sid}.essay.{key}: {essay.get(key)!r}는 {allowed} 중 하나여야 해요")
        verified = (
            site.get("status") == "verified"
            or site.get("verified_fields")
            or any(note.get("status") == "verified" for note in site.get("notes") or [])
        )
        if verified and not (site.get("sources") and site.get("checked")):
            problems.append(f"{sid}: 확인한 내용이 있으면 sources와 checked가 필요해요")
        for note in site.get("notes") or []:
            if note.get("status") not in STATUSES or not note.get("ko") or not note.get("en"):
                problems.append(f"{sid}: 메모마다 status와 ko·en 글이 필요해요")
        for source in site.get("sources") or []:
            if not str(source.get("url", "")).startswith("https://") or not source.get("title"):
                problems.append(f"{sid}: 출처는 https 주소와 제목이 필요해요")
    types: set[str] = set()
    for item in data.get("question_types") or []:
        tid = item.get("id") or "?"
        if tid in types:
            problems.append(f"question_types.{tid}: 같은 id가 두 번 있어요")
        types.add(tid)
        if not item.get("aliases"):
            problems.append(f"question_types.{tid}: aliases가 비어 있어요")
        for group in ("label", "guide"):
            if not all((item.get(group) or {}).get(lang) for lang in LANGUAGES):
                problems.append(f"question_types.{tid}.{group}: ko·ja·en이 모두 필요해요")
    if problems:
        raise RegistryError("; ".join(problems))


@lru_cache(maxsize=1)
def load() -> dict:
    data = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    validate(data)
    return data


def sites() -> list[dict]:
    return load()["sites"]


def site(site_id: str | None) -> dict | None:
    if not site_id:
        return None
    return next((entry for entry in sites() if entry["id"] == site_id), None)


def question_types() -> list[dict]:
    return load()["question_types"]


def field_label(key: str, language: str = "ko") -> str:
    label = load()["fields"].get(key) or {}
    return label.get(language) or label.get("ko") or key


def essay_rule(site_id: str | None) -> dict | None:
    """그 사이트 문항의 분량 세는 기본값(textrules 인자 + basis + status). 사이트를 모르면 None."""
    entry = site(site_id)
    if not entry:
        return None
    essay = entry["essay"]
    return {
        "rule": {"unit": essay["unit"], "newline": essay["newline"], "encoding": essay["encoding"]},
        "basis": essay["basis"],
        "status": essay["status"],
    }
