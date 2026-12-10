"""공용 벡터로 Python 폴백과 Rust 구현(설치된 경우)을 함께 검증하고, 무작위 입력으로 두 구현을 대조한다."""

import json
import pathlib
import random

import pytest

from intro.textrules import fallback

VECTORS = json.loads(
    (pathlib.Path(__file__).resolve().parents[3] / "fixtures" / "textrules-vectors.json").read_text(
        encoding="utf-8"
    )
)

IMPLS = [pytest.param(fallback, id="python")]
try:
    import intro_textrules

    IMPLS.append(pytest.param(intro_textrules, id="rust"))
except ImportError:
    intro_textrules = None


def _name(impl) -> str:
    return impl.IMPLEMENTATION


@pytest.mark.parametrize("impl", IMPLS)
@pytest.mark.parametrize("case", VECTORS["count"], ids=lambda c: c["name"])
def test_count_vectors(impl, case):
    if _name(impl) in case.get("skip", []):
        pytest.skip("이 구현은 근사 계산만 지원")
    got = impl.count(case["text"], **case["rule"])
    for field, want in case["expect"].items():
        assert got[field] == want, (field, got)


@pytest.mark.parametrize("impl", IMPLS)
@pytest.mark.parametrize("case", VECTORS["pii_scan"], ids=lambda c: c["name"])
def test_pii_scan_vectors(impl, case):
    got = [(m["kind"], m["text"], m["start"], m["end"]) for m in impl.scan_pii(case["text"])]
    want = [(e["kind"], e["text"], e["start_char"], e["end_char"]) for e in case["expect"]]
    assert got == want


@pytest.mark.parametrize("impl", IMPLS)
@pytest.mark.parametrize("case", VECTORS["pii_mask"], ids=lambda c: c["name"])
def test_pii_mask_vectors(impl, case):
    known = [tuple(k) for k in case["known"]]
    masked, tokens = impl.mask_pii(case["text"], known)
    assert masked == case["expect_text"]
    assert len(tokens) == case["expect_tokens"]
    assert impl.unmask(masked, tokens) == case["text"]


# 두 인코딩(CP949/Shift_JIS) 모두에서 Python 코덱과 WHATWG 인코더의 결과가 같다고 확인된 문자만 사용
_POOL = (
    list("abcXYZ019 .,!?-") * 4
    + ["\n", "\r\n", "\t", "　", "한"]
    + [chr(c) for c in random.Random(7).sample(range(0xAC00, 0xD7A4), 40)]
    + list("ㄱㅏあいうアイウ日本語韓國ｱｲｳ")
    + ["😀", "👍🏽", "𠜎"]
)


@pytest.mark.skipif(intro_textrules is None, reason="Rust 확장이 설치되지 않음(uv sync --extra rust)")
def test_python_fallback_matches_rust_on_random_inputs():
    rng = random.Random(42)
    rules = [
        {"unit": u, "newline": n, "encoding": e, "normalize": z}
        for u in ("grapheme", "code_point", "utf16")
        for n in ("lf", "crlf")
        for e in ("utf8", "cp949", "shift_jis")
        for z in (True, False)
    ]
    for _ in range(300):
        text = "".join(rng.choice(_POOL) for _ in range(rng.randint(0, 40)))
        for rule in rules:
            assert fallback.count(text, **rule) == intro_textrules.count(text, **rule), (text, rule)
        assert fallback.scan_pii(text) == intro_textrules.scan_pii(text)


def test_word_limit_counts_whitespace_separated_words():
    from intro import textrules

    status = textrules.check_limit("Reduced load time\nfrom 4.2s to 1.6s.", 5, basis="words")
    assert status["used"] == 7 and status["over"] is True
    assert textrules.count("  ")["words"] == 0
