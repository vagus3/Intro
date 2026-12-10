"""선택한 보관함 항목을 공고에 맞춰 추천받는다: 검증 → 마스킹 → 모델 검토 → 출력 검증 → 복원.

- 서버는 아무것도 저장하지 않는다. 감사 기록에는 항목 수·종류·글자 수만 남긴다.
- 링크와 첨부 파일은 받지 않는다. 항목 id는 클라이언트 값을 그대로 돌려주고, 모델에는 I1, I2 …를 쓴다.
- 모델 출력에서 모르는 ref, 틀린 relevance, 범위 밖 문항 번호는 버린다.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field

from intro import textrules

from .prompts import SYSTEM_RECOMMEND, esc
from .providers import LLMProvider, complete

KIND_LABEL = {
    "skill": "기술 스택",
    "trait": "성격·강점",
    "activity": "활동",
    "career": "경력",
    "project": "프로젝트",
}
RELEVANCE = ("high", "medium", "low")
MAX_ITEMS = 20
MAX_TOTAL_CHARS = 24000
FIT_CHARS = 400
GAP_CHARS = 200
HOW_CHARS = 300
MAX_GAPS = 5

# 요청 한도. parse_request와 API 문서(intro/openapi.py)가 같은 값을 쓴다.
COMPANY_CHARS = 120
ROLE_CHARS = 120
TALENT_LINES, TALENT_CHARS = 10, 150
SKILLS_MAX, SKILL_CHARS = 15, 40  # 필수·우대 기술 각각
QUESTIONS_MAX, QUESTION_CHARS = 10, 300
ITEM_ID_CHARS = 80
ITEM_TITLE_CHARS = 120
ITEM_TEXT_CHARS = 1500
ITEM_PERIOD_CHARS = 60
TAGS_MAX, TAG_CHARS = 5, 20
NAME_CHARS = 60
# 출력 토큰: 기본 600 + 항목당 200, 최대 4000. 온도는 낮게(같은 입력에 비슷한 추천).
OUTPUT_TOKENS_BASE, OUTPUT_TOKENS_PER_ITEM, OUTPUT_TOKENS_MAX = 600, 200, 4000
TEMPERATURE = 0.2


class InvalidRecommendation(ValueError):
    pass


class RecommendationError(Exception):
    pass


@dataclass
class RecItem:
    id: str
    kind: str
    title: str
    text: str
    period: str = ""
    tags: list[str] = field(default_factory=list)


@dataclass
class RecommendInput:
    company: str
    role: str
    talent: list[str]
    required: list[str]
    preferred: list[str]
    questions: list[str]
    items: list[RecItem]
    name: str | None = None

    def total_chars(self) -> int:
        texts = [self.company, self.role, *self.talent, *self.required, *self.preferred, *self.questions]
        for item in self.items:
            texts += [item.title, item.text, item.period, *item.tags]
        return sum(len(text) for text in texts)


def _text(value: object, *, limit: int, required: bool = False) -> str:
    if value is None:
        value = ""
    if not isinstance(value, str) or len(value) > limit:
        raise InvalidRecommendation("입력 형식이 올바르지 않아요.")
    if required and not value.strip():
        raise InvalidRecommendation("입력 형식이 올바르지 않아요.")
    return value


def _list(value: object, *, max_count: int, max_len: int) -> list[str]:
    if value is None:
        return []
    if not isinstance(value, list) or len(value) > max_count:
        raise InvalidRecommendation("입력 형식이 올바르지 않아요.")
    return [_text(entry, limit=max_len, required=True) for entry in value]


def parse_request(payload: object) -> RecommendInput:
    if not isinstance(payload, dict):
        raise InvalidRecommendation("요청 형식이 올바르지 않아요.")
    posting = payload.get("posting")
    if not isinstance(posting, dict):
        raise InvalidRecommendation("공고 정보가 없어요.")
    company = _text(posting.get("company"), limit=COMPANY_CHARS, required=True)
    role = _text(posting.get("role"), limit=ROLE_CHARS)
    talent = _list(posting.get("talent"), max_count=TALENT_LINES, max_len=TALENT_CHARS)
    required = _list(posting.get("required"), max_count=SKILLS_MAX, max_len=SKILL_CHARS)
    preferred = _list(posting.get("preferred"), max_count=SKILLS_MAX, max_len=SKILL_CHARS)
    questions = _list(posting.get("questions"), max_count=QUESTIONS_MAX, max_len=QUESTION_CHARS)

    raw_items = payload.get("items")
    if not isinstance(raw_items, list) or not 1 <= len(raw_items) <= MAX_ITEMS:
        raise InvalidRecommendation(f"항목은 1~{MAX_ITEMS}개를 골라야 해요.")
    items: list[RecItem] = []
    seen: set[str] = set()
    for entry in raw_items:
        if not isinstance(entry, dict):
            raise InvalidRecommendation("항목 형식이 올바르지 않아요.")
        item_id = _text(entry.get("id"), limit=ITEM_ID_CHARS, required=True)
        if item_id in seen:
            raise InvalidRecommendation("같은 항목이 두 번 들어 있어요.")
        seen.add(item_id)
        kind = entry.get("kind")
        if kind not in KIND_LABEL:
            raise InvalidRecommendation("항목 종류가 올바르지 않아요.")
        tags = _list(entry.get("tags"), max_count=TAGS_MAX, max_len=TAG_CHARS)
        items.append(
            RecItem(
                id=item_id,
                kind=kind,
                title=_text(entry.get("title"), limit=ITEM_TITLE_CHARS, required=True),
                text=_text(entry.get("text"), limit=ITEM_TEXT_CHARS),
                period=_text(entry.get("period"), limit=ITEM_PERIOD_CHARS),
                tags=tags,
            )
        )
    name = _text(payload.get("name"), limit=NAME_CHARS) or None
    inp = RecommendInput(company, role, talent, required, preferred, questions, items, name)
    if inp.total_chars() > MAX_TOTAL_CHARS:
        raise InvalidRecommendation("보낼 내용이 너무 길어요.")
    return inp


def _posting_block(inp: RecommendInput) -> list[str]:
    lines = ["<posting>", f"<company>{esc(inp.company)}</company>", f"<role>{esc(inp.role)}</role>"]
    lines.append("<talent>" + "".join(f"<line>{esc(t)}</line>" for t in inp.talent) + "</talent>")
    lines.append(f"<required>{esc(', '.join(inp.required))}</required>")
    lines.append(f"<preferred>{esc(', '.join(inp.preferred))}</preferred>")
    questions = "".join(f'<question n="{n}">{esc(q)}</question>' for n, q in enumerate(inp.questions, 1))
    lines.append(f"<questions>{questions}</questions>")
    lines.append("</posting>")
    return lines


def build_prompt(
    inp: RecommendInput, known: list[tuple[str, str]] | None = None
) -> tuple[str, str, list[dict], dict[str, str]]:
    """(system, 마스킹된 user, 복원용 tokens, ref→항목 id)를 만든다."""
    lines = _posting_block(inp)
    refs: dict[str, str] = {}
    lines.append("<candidates>")
    for number, item in enumerate(inp.items, 1):
        ref = f"I{number}"
        refs[ref] = item.id
        body = [f"제목: {item.title}"]
        if item.text:
            body.append(f"내용: {item.text}")
        if item.tags:
            body.append(f"태그: {', '.join(item.tags)}")
        period = esc(item.period)
        lines.append(
            f'<candidate ref="{ref}" kind="{KIND_LABEL[item.kind]}" period="{period}">'
            + esc("\n".join(body))
            + "</candidate>"
        )
    lines.append("</candidates>")
    entities = ([("NAME", inp.name)] if inp.name else []) + list(known or [])
    user, tokens = textrules.mask_pii("\n".join(lines), entities)
    return SYSTEM_RECOMMEND, user, tokens, refs


def _clip(text: str, limit: int) -> str:
    return text if len(text) <= limit else text[: limit - 1] + "…"


def parse_output(output: str, refs: dict[str, str], question_count: int, tokens: list[dict]) -> dict:
    """모델 출력을 검증해 화면에 보여도 되는 형태로 만든다. 쓸 수 있는 내용이 없으면 RecommendationError."""
    start, end = output.find("{"), output.rfind("}")
    if start < 0 or end <= start:
        raise RecommendationError("출력에 JSON이 없어요.")
    try:
        data = json.loads(output[start : end + 1])
    except ValueError as exc:
        raise RecommendationError("JSON을 읽을 수 없어요.") from exc
    if not isinstance(data, dict):
        raise RecommendationError("JSON 객체가 아니에요.")

    def plain(value: object, limit: int) -> str:
        if not isinstance(value, str):
            return ""
        return _clip(textrules.unmask(value, tokens).strip(), limit)

    per_item: list[dict] = []
    seen: set[str] = set()
    for entry in data.get("per_item") or []:
        if not isinstance(entry, dict):
            continue
        ref = entry.get("ref")
        relevance = entry.get("relevance")
        if ref not in refs or ref in seen or relevance not in RELEVANCE:
            continue
        seen.add(ref)
        question = entry.get("question")
        target = (
            question - 1
            if isinstance(question, int)
            and not isinstance(question, bool)
            and 1 <= question <= question_count
            else None
        )
        per_item.append(
            {
                "ref": ref,
                "relevance": relevance,
                "how_to_use": plain(entry.get("how_to_use"), HOW_CHARS),
                "target_question": target,
            }
        )

    order: list[str] = []
    for ref in data.get("order") or []:
        if ref in refs and ref not in order:
            order.append(ref)
    if not order:
        rank = {level: index for index, level in enumerate(RELEVANCE)}
        order = [entry["ref"] for entry in sorted(per_item, key=lambda e: rank[e["relevance"]])]

    gaps = [text for text in (plain(g, GAP_CHARS) for g in (data.get("gaps") or [])[:MAX_GAPS]) if text]
    fit = plain(data.get("fit_summary"), FIT_CHARS)
    if not per_item and not fit:
        raise RecommendationError("쓸 수 있는 추천이 없어요.")
    return {
        "fit_summary": fit,
        "per_item": [
            {
                "id": refs[entry["ref"]],
                "relevance": entry["relevance"],
                "how_to_use": entry["how_to_use"],
                "target_question": entry["target_question"],
            }
            for entry in per_item
        ],
        "gaps": gaps,
        "suggested_order": [refs[ref] for ref in order],
    }


async def recommend(
    inp: RecommendInput, provider: LLMProvider, known: list[tuple[str, str]] | None = None
) -> dict:
    system, user, tokens, refs = build_prompt(inp, known)
    count = len(inp.items)
    output = await complete(
        provider,
        system=system,
        user=user,
        max_tokens=min(OUTPUT_TOKENS_MAX, OUTPUT_TOKENS_BASE + OUTPUT_TOKENS_PER_ITEM * count),
        temperature=TEMPERATURE,
    )
    return parse_output(output, refs, len(inp.questions), tokens)
