"""텍스트 규칙 엔진의 순수 Python 폴백.

crates/textrules-core(Rust)와 **같은 결과**를 내도록 옮긴 구현이다. 규칙을 바꿀 때는
Rust → 벡터(fixtures/textrules-vectors.json) → 이 파일 → TS 폴백 순서로 함께 바꾼다.
"""

from __future__ import annotations

import re
import unicodedata

import regex

IMPLEMENTATION = "python"

# 유니코드 White_Space 속성과 같은 집합(Rust textrules_core::is_whitespace와 동일)
_WHITESPACE = frozenset(
    [chr(c) for c in range(0x09, 0x0E)]
    + [chr(c) for c in (0x20, 0x85, 0xA0, 0x1680, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000)]
    + [chr(c) for c in range(0x2000, 0x200B)]
)
_INVISIBLE = {"​": "", "﻿": "", "⁠": ""}
_GRAPHEME = regex.compile(r"\X")
# WHATWG EUC-KR = windows-949, WHATWG Shift_JIS ≈ windows-31j(cp932)
_LEGACY_CODECS = {"cp949": "cp949", "shift_jis": "cp932"}

_UNITS = {"grapheme", "code_point", "utf16"}
_NEWLINES = {"lf", "crlf"}
_ENCODINGS = {"utf8", *_LEGACY_CODECS}
_BASES = {"with_spaces", "without_spaces", "bytes", "words"}


def _split_whitespace(text: str) -> list[str]:
    """Rust str::split(is_whitespace)와 같은 규칙: 공백류 한 글자마다 나눈다(빈 조각 포함)."""
    parts, current = [], []
    for ch in text:
        if ch in _WHITESPACE:
            parts.append("".join(current))
            current = []
        else:
            current.append(ch)
    parts.append("".join(current))
    return parts


def _unify_newlines(text: str) -> str:
    return text.replace("\r\n", "\n").replace("\r", "\n")


def _normalize_text(text: str) -> str:
    t = _unify_newlines(text)
    for ch, repl in _INVISIBLE.items():
        t = t.replace(ch, repl)
    t = t.replace(" ", " ")
    return unicodedata.normalize("NFC", t)


normalize = _normalize_text


def _unit_len(s: str, unit: str) -> int:
    if unit == "grapheme":
        return len(_GRAPHEME.findall(s))
    if unit == "code_point":
        return len(s)
    return len(s.encode("utf-16-le")) // 2


def _legacy_len(text: str, codec: str) -> tuple[int, int]:
    total = unencodable = 0
    for ch in text:
        if ord(ch) < 0x80:
            total += 1
            continue
        try:
            total += len(ch.encode(codec))
        except UnicodeEncodeError:
            unencodable += 1
            total += len(f"&#{ord(ch)};")  # 레거시 폼이 보내는 숫자 문자 참조
    return total, unencodable


def _validate(unit: str, newline: str, encoding: str) -> None:
    if unit not in _UNITS:
        raise ValueError(f"unknown unit: {unit}")
    if newline not in _NEWLINES:
        raise ValueError(f"unknown newline: {newline}")
    if encoding not in _ENCODINGS:
        raise ValueError(f"unknown encoding: {encoding}")


def count(
    text: str,
    *,
    unit: str = "grapheme",
    newline: str = "lf",
    encoding: str = "utf8",
    normalize: bool = True,  # noqa: A002 - Rust 바인딩과 같은 키워드 이름 유지
) -> dict:
    _validate(unit, newline, encoding)
    t = _normalize_text(text) if normalize else _unify_newlines(text)
    newlines = t.count("\n")
    extra = newlines if newline == "crlf" else 0
    without = "".join(ch for ch in t if ch not in _WHITESPACE)
    if encoding == "utf8":
        nbytes, unencodable = len(t.encode("utf-8")), 0
    else:
        nbytes, unencodable = _legacy_len(t, _LEGACY_CODECS[encoding])
    return {
        "chars_with_spaces": _unit_len(t, unit) + extra,
        "chars_without_spaces": _unit_len(without, unit),
        "bytes": nbytes + extra,
        "lines": 0 if not t else newlines + 1,
        "unencodable": unencodable,
        "words": len([part for part in _split_whitespace(t) if part]),
    }


def check_limit(
    text: str,
    max: int,  # noqa: A002
    *,
    basis: str = "with_spaces",
    min: int | None = None,  # noqa: A002
    unit: str = "grapheme",
    newline: str = "lf",
    encoding: str = "utf8",
    normalize: bool = True,  # noqa: A002
) -> dict:
    if basis not in _BASES:
        raise ValueError(f"unknown basis: {basis}")
    c = count(text, unit=unit, newline=newline, encoding=encoding, normalize=normalize)
    used = {
        "with_spaces": c["chars_with_spaces"],
        "without_spaces": c["chars_without_spaces"],
        "words": c["words"],
    }.get(basis, c["bytes"])
    return {
        "used": used,
        "max": max,
        "remaining": max - used,
        "over": used > max,
        "under": min is not None and used < min,
        "ratio": 0.0 if max == 0 else used / max,
    }


# --- PII -------------------------------------------------------------------
# (kind, label, pattern) — 순서가 겹칠 때의 우선순위
_PII = [
    (
        "email",
        "EMAIL",
        re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,}"),
    ),
    (
        "rrn",
        "RRN",
        re.compile(r"[0-9]{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12][0-9]|3[01])[ \t]*-?[ \t]*[1-8][0-9]{6}"),
    ),
    ("driver_license", "DRIVER_LICENSE", re.compile(r"[0-9]{2}-[0-9]{2}-[0-9]{6}-[0-9]{2}")),
    ("card", "CARD", re.compile(r"[0-9](?:[ \-]?[0-9]){12,18}")),
    (
        "phone",
        "PHONE",
        re.compile(
            r"(?:\+82[ \-.]?0?|0)(?:1[016789]|2|[3-6][1-5]|70|50[0-9])[ \-.)]?[0-9]{3,4}[ \-.]?[0-9]{4}"
        ),
    ),
    ("passport", "PASSPORT", re.compile(r"[MSRODG](?:[0-9]{8}|[0-9]{3}[A-Z][0-9]{4})")),
]
_PLACEHOLDER = re.compile(r"\{\{\s*([A-Z0-9_]+_[0-9]+)\s*\}\}")


def _is_ascii_digit(c: str) -> bool:
    return "0" <= c <= "9"


def _is_ascii_alnum(c: str) -> bool:
    return c.isascii() and c.isalnum()


def _boundary_ok(kind: str, text: str, start: int, end: int) -> bool:
    before = text[start - 1] if start > 0 else None
    after = text[end] if end < len(text) else None
    if kind == "email":

        def blocks(c: str) -> bool:
            return _is_ascii_alnum(c) or c in "._%+-"
    elif kind == "passport":
        blocks = _is_ascii_alnum
    else:
        blocks = _is_ascii_digit
    return not (before is not None and blocks(before)) and not (after is not None and blocks(after))


def _luhn_ok(digits: list[int]) -> bool:
    total = 0
    for i, d in enumerate(reversed(digits)):
        v = d * 2 if i % 2 == 1 else d
        total += v - 9 if v > 9 else v
    return total % 10 == 0


def _extra_check(kind: str, matched: str) -> bool:
    if kind != "card":
        return True
    digits = [int(c) for c in matched if _is_ascii_digit(c)]
    return 13 <= len(digits) <= 19 and _luhn_ok(digits)


def _resolve(spans: list[tuple[int, int, int, str, str | None]]) -> list:
    # span = (priority, start, end, label, kind)
    accepted: list = []
    for span in sorted(spans, key=lambda s: (s[0], s[1])):
        _, start, end, _, _ = span
        if all(end <= a[1] or start >= a[2] for a in accepted):
            accepted.append(span)
    return sorted(accepted, key=lambda s: s[1])


def _pii_spans(text: str) -> list:
    spans = []
    for priority, (kind, label, pattern) in enumerate(_PII, start=1):
        for m in pattern.finditer(text):
            if _boundary_ok(kind, text, m.start(), m.end()) and _extra_check(kind, m.group()):
                spans.append((priority, m.start(), m.end(), label, kind))
    return _resolve(spans)


def scan_pii(text: str) -> list[dict]:
    return [
        {"kind": kind, "text": text[start:end], "start": start, "end": end}
        for _, start, end, _, kind in _pii_spans(text)
    ]


def _sanitize_label(label: str) -> str:
    cleaned = "".join(c.upper() if _is_ascii_alnum(c) else "_" for c in label)
    return cleaned or "ENTITY"


def mask_pii(text: str, known: list[tuple[str, str]] | None = None) -> tuple[str, list[dict]]:
    spans = []
    usable = [(label, value) for label, value in (known or []) if len(value) >= 2]
    # Rust와 같이 UTF-8 바이트 길이 기준 내림차순(긴 값 우선)
    for label, value in sorted(usable, key=lambda kv: -len(kv[1].encode("utf-8"))):
        start = text.find(value)
        while start != -1:
            spans.append((0, start, start + len(value), _sanitize_label(label), None))
            start = text.find(value, start + len(value))
    spans = _resolve(spans + _pii_spans(text))

    out: list[str] = []
    tokens: list[dict] = []
    cursor = 0
    for _, start, end, label, _ in spans:
        out.append(text[cursor:start])
        original = text[start:end]
        existing = next((t for t in tokens if t["label"] == label and t["original"] == original), None)
        if existing is None:
            n = sum(1 for t in tokens if t["label"] == label) + 1
            existing = {"placeholder": f"{{{{{label}_{n}}}}}", "original": original, "label": label}
            tokens.append(existing)
        out.append(existing["placeholder"])
        cursor = end
    out.append(text[cursor:])
    return "".join(out), tokens


def unmask(text: str, tokens: list[dict]) -> str:
    lookup = {t["placeholder"]: t["original"] for t in tokens}

    def repl(m: re.Match) -> str:
        return lookup.get("{{" + m.group(1) + "}}", m.group(0))

    return _PLACEHOLDER.sub(repl, text)
