"""답변 하나에 대한 AI 피드백: 개인정보 마스킹 → 모델 검토 → 출력 검증 → 복원.

- 답변과 피드백은 서버에 저장하지 않는다. 감사 기록에는 글자 수·키워드 수만 남긴다.
- 모델 출력은 JSON 객체에서 summary·strengths·improvements만 골라 개수와 길이를 자른다.
  quote는 답변에 실제로 있는 구절만 남긴다. 쓸 수 있는 결과가 없으면 None을 돌려주고, 뷰가 502로 답한다.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field

from intro import textrules

from .prompts import BASIS_LABEL, BASIS_UNIT, FEEDBACK_LANGUAGE, SYSTEM_FEEDBACK, esc
from .providers import LLMProvider, complete

SUMMARY_CHARS = 300
ITEM_CHARS = 200
SUGGESTION_CHARS = 300
QUOTE_CHARS = 120
MAX_STRENGTHS = 3
MAX_IMPROVEMENTS = 4
_ANSWER_BLOCK = re.compile(r"<answer>\n(.*)\n</answer>", re.S)


@dataclass
class FeedbackRequest:
    company: str
    role: str
    question: str
    answer: str
    limit_max: int | None = None
    basis: str = "with_spaces"
    newline: str = "lf"
    encoding: str = "utf8"
    keywords: list[str] = field(default_factory=list)
    name: str | None = None
    lang: str = "ko"


def _fold(text: str) -> str:
    return " ".join(text.split())


def build_feedback_prompt(
    req: FeedbackRequest, known: list[tuple[str, str]] | None = None
) -> tuple[str, str, list[dict]]:
    """(system, 마스킹된 user, 복원용 tokens)를 만든다. 이름과 저장된 인적 사항을 가린다."""
    lines = [
        "<posting>",
        f"<company>{esc(req.company)}</company>",
        f"<role>{esc(req.role)}</role>",
        f"<question>{esc(req.question)}</question>",
    ]
    if req.keywords:
        lines.append(f"<keywords>{esc(', '.join(req.keywords))}</keywords>")
    lines.append("</posting>")
    if req.limit_max is not None:
        status = textrules.check_limit(
            req.answer, req.limit_max, basis=req.basis, newline=req.newline, encoding=req.encoding
        )
        unit = BASIS_UNIT.get(req.basis, "자")
        percent = round(status["ratio"] * 100)
        used = status["used"]
        label = BASIS_LABEL[req.basis]
        lines.append(f"<length>{label} {used}{unit} / 제한 {req.limit_max}{unit} ({percent}%)</length>")
    lines.append(f"<answer>\n{esc(req.answer)}\n</answer>")
    entities = ([("NAME", req.name)] if req.name else []) + list(known or [])
    user, tokens = textrules.mask_pii("\n".join(lines), entities)
    system = SYSTEM_FEEDBACK + "\n" + FEEDBACK_LANGUAGE[req.lang]
    return system, user, tokens


def normalize_feedback(output: str, tokens: list[dict], sent_answer: str) -> dict | None:
    """모델 출력을 검증해 화면에 보여도 되는 형태로 만든다. 쓸 수 있는 내용이 없으면 None."""
    start, end = output.find("{"), output.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        data = json.loads(output[start : end + 1])
    except ValueError:
        return None
    if not isinstance(data, dict):
        return None

    def clean(value: object, limit: int) -> str | None:
        if not isinstance(value, str):
            return None
        plain = _fold(textrules.unmask(_fold(value), tokens))
        if not plain:
            return None
        return plain if len(plain) <= limit else plain[: limit - 1] + "…"

    summary = clean(data.get("summary"), SUMMARY_CHARS) or ""
    strengths: list[str] = []
    for value in data.get("strengths") or []:
        text = clean(value, ITEM_CHARS)
        if text:
            strengths.append(text)
        if len(strengths) == MAX_STRENGTHS:
            break

    improvements: list[dict] = []
    sent_folded = _fold(sent_answer)
    for item in data.get("improvements") or []:
        if not isinstance(item, dict):
            continue
        issue = clean(item.get("issue"), ITEM_CHARS)
        suggestion = clean(item.get("suggestion"), SUGGESTION_CHARS)
        if not issue or not suggestion:
            continue
        quote = None
        raw_quote = item.get("quote")
        if isinstance(raw_quote, str) and _fold(raw_quote) and _fold(raw_quote) in sent_folded:
            quote = clean(raw_quote, QUOTE_CHARS)
        improvements.append({"issue": issue, "suggestion": suggestion, "quote": quote})
        if len(improvements) == MAX_IMPROVEMENTS:
            break

    if not (summary or strengths or improvements):
        return None
    return {"summary": summary, "strengths": strengths, "improvements": improvements}


async def review_answer(
    req: FeedbackRequest, provider: LLMProvider, known: list[tuple[str, str]] | None = None
) -> dict | None:
    system, user, tokens = build_feedback_prompt(req, known)
    found = _ANSWER_BLOCK.search(user)
    sent_answer = found.group(1) if found else ""
    output = await complete(provider, system=system, user=user, max_tokens=1500, temperature=0.3)
    return normalize_feedback(output, tokens, sent_answer)
