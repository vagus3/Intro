"""문항 글에 맞는 문항 유형 찾기(하이브리드 검색).

두 신호를 함께 쓴다.
1. 키워드: 별칭("지원동기", "志望動機", "why do you want" …)이 문항에 그대로 들어 있으면
   가장 강한 신호다.
   띄어쓰기·기호는 지우고 비교한다("지원 동기를" ⊃ "지원동기").
2. 글자 조각: 별칭의 두 글자 조각(bigram)이 문항에 얼마나 들어 있는지(포함률). 어미·조사가 끼어도
   ("지원하게 된 동기", "志望の動機") 잡는다. 한국어·일본어 별칭에만 쓴다
   (영어는 낱말이 띄어 있어 키워드로 충분하고, "tell us about…"처럼 앞부분만 같은 다른 질문을 잘못 잡기 쉽다).
지식이 작고 정확해야 하는 값(분량·항목)은 검색이 아니라 표에서 바로 찾는다(registry). 회사별 문항 모음처럼
지식이 커지면 이 자리에 벡터 검색을 더해 점수를 합친다.
"""

from __future__ import annotations

import re
import unicodedata
from collections import Counter
from dataclasses import dataclass

from .registry import question_types

KEYWORD = 1.0  # 별칭이 그대로 들어 있을 때
FUZZY = 0.85  # 글자 조각 포함률에 곱하는 값
THRESHOLD = 0.5  # 이보다 낮으면 유형을 붙이지 않는다
_SKIP = re.compile(r"[\s\W_]+", re.UNICODE)
_CJK = re.compile(r"[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7a3]")


def compact(text: str) -> str:
    """NFKC 정규화, 소문자, 띄어쓰기·기호 제거."""
    return _SKIP.sub("", unicodedata.normalize("NFKC", text or "").lower())


def bigrams(text: str) -> Counter:
    return Counter(text[i : i + 2] for i in range(len(text) - 1))


def containment(alias: Counter, question: Counter) -> float:
    """별칭 조각 가운데 문항에도 있는 비율(0~1)."""
    total = sum(alias.values())
    if not total:
        return 0.0
    return sum(min(count, question[gram]) for gram, count in alias.items()) / total


@dataclass(frozen=True)
class Match:
    type_id: str
    score: float
    keyword: str | None  # 그대로 들어 있던 별칭(없으면 None)


def match_question(text: str, limit: int = 2) -> list[Match]:
    """점수가 높은 문항 유형부터 limit개. 같은 점수면 더 긴(구체적인) 별칭, 그다음 표의 순서."""
    question = compact(text)
    if len(question) < 2:
        return []
    grams = bigrams(question)
    ranked: list[tuple[float, int, int, Match]] = []
    for order, item in enumerate(question_types()):
        keyword: str | None = None
        fuzzy = 0.0
        for alias in item["aliases"]:
            folded = compact(alias)
            longer = keyword is None or len(folded) > len(compact(keyword))
            if len(folded) >= 2 and folded in question and longer:
                keyword = alias
            if len(folded) >= 3 and _CJK.search(folded):
                fuzzy = max(fuzzy, containment(bigrams(folded), grams))
        score = max(KEYWORD if keyword else 0.0, FUZZY * fuzzy)
        if score >= THRESHOLD:
            match = Match(item["id"], round(score, 4), keyword)
            ranked.append((-score, -len(compact(keyword or "")), order, match))
    ranked.sort(key=lambda row: row[:3])
    return [row[3] for row in ranked[:limit]]
