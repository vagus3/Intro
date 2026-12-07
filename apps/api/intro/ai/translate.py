"""이력서 번역(한국어 → 일본어·영어): 개인정보 마스킹 → 묶음별 번역 → 복원.

- 이력서는 아직 브라우저에만 저장되므로 원문을 요청 본문으로 받는다.
  서버에는 남기지 않는다(감사 로그에는 개수만).
- 이름·연락처는 자리표시자로 바꿔 보내고, 이름은 사용자가 정한 대상 언어 표기(name_target)로 복원한다.
- 원문 안의 지시문은 따르지 않게 한다(번역할 글일 뿐, 시스템 규칙 7).
- 긴 이력서는 여러 묶음으로 나눠 동시에(최대 3개) 요청한다.
  빠진 항목은 missing으로 돌려준다(임의로 채우지 않음).
"""

from __future__ import annotations

import asyncio
import re
from dataclasses import dataclass

from intro import textrules

from .prompts import SYSTEM_TRANSLATE_EN, SYSTEM_TRANSLATE_JA, esc
from .providers import LLMProvider, complete

BATCH_CHARS = 1800
BATCH_ITEMS = 15
CONCURRENCY = 3
TARGETS = ("ja", "en")
_SYSTEM = {"ja": SYSTEM_TRANSLATE_JA, "en": SYSTEM_TRANSLATE_EN}
# 번역문이 원문보다 얼마나 길어질 수 있는지(토큰 한도). 영어는 한국어보다 훨씬 길다.
_GROWTH = {"ja": 2, "en": 3}
_ITEM = re.compile(r'<item id="(t\d+)"[^>]*>(.*?)</item>', re.S)


@dataclass
class TranslationItem:
    key: str
    text: str
    kind: str  # "prose" | "short"


def batches(items: list[TranslationItem]) -> list[list[tuple[str, TranslationItem]]]:
    """요청 순서를 지키며 글자 수·개수 기준으로 묶는다. 각 항목에는 서버가 정한 id(t1, t2 …)를 붙인다."""
    groups: list[list[tuple[str, TranslationItem]]] = []
    current: list[tuple[str, TranslationItem]] = []
    size = 0
    for index, item in enumerate(items):
        if current and (size + len(item.text) > BATCH_CHARS or len(current) >= BATCH_ITEMS):
            groups.append(current)
            current, size = [], 0
        current.append((f"t{index + 1}", item))
        size += len(item.text)
    if current:
        groups.append(current)
    return groups


def build_user_prompt(
    group: list[tuple[str, TranslationItem]], entities: list[tuple[str, str]]
) -> tuple[str, list[dict]]:
    body = "\n".join(f'<item id="{ref}" kind="{item.kind}">{esc(item.text)}</item>' for ref, item in group)
    return textrules.mask_pii(f"<items>\n{body}\n</items>", entities)


def restore(text: str, tokens: list[dict], name_target: str | None) -> str:
    if name_target:
        tokens = [{**t, "original": name_target} if t.get("label") == "NAME" else t for t in tokens]
    return textrules.unmask(text, tokens).strip()


async def translate_items(
    items: list[TranslationItem],
    provider: LLMProvider,
    *,
    name: str | None = None,
    name_target: str | None = None,
    known: list[tuple[str, str]] | None = None,
    target: str = "ja",
) -> tuple[dict[str, str], list[str]]:
    """반환: ({요청 key: 번역문}, [번역을 받지 못한 key])

    known은 계정에 저장된 인적 사항(영문 이름·생년월일·주소 등)이다. 글에 나오면 가려서 보낸다.
    """
    entities = ([("NAME", name)] if name else []) + list(known or [])
    limit = asyncio.Semaphore(CONCURRENCY)

    async def run(group: list[tuple[str, TranslationItem]]) -> dict[str, str]:
        user, tokens = build_user_prompt(group, entities)
        chars = sum(len(item.text) for _, item in group)
        async with limit:
            output = await complete(
                provider,
                system=_SYSTEM[target],
                user=user,
                max_tokens=min(8192, chars * _GROWTH[target] + 500),
                temperature=0.2,
            )
        refs = {ref: item.key for ref, item in group}
        found: dict[str, str] = {}
        for ref, text in _ITEM.findall(output):
            value = restore(text, tokens, name_target)
            if ref in refs and value:
                found[refs[ref]] = value
        return found

    translated: dict[str, str] = {}
    for found in await asyncio.gather(*(run(group) for group in batches(items))):
        translated.update(found)
    missing = [item.key for item in items if item.key not in translated]
    return translated, missing
