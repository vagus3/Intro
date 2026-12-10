"""LLM 제공자 추상화.

- FakeProvider: 개발·테스트용. API 키 없이 전체 흐름(스트리밍·분량 맞추기·저장)을 돌려볼 수 있다.
- OpenAICompatibleProvider: `/chat/completions` 스트리밍 호환 API(OpenAI, Upstage, vLLM, Ollama 등).

제공자 선택 시 확인할 것(docs/01-security.md):
API 입력을 학습에 쓰지 않는 약관인지, 데이터 보관(로그) 기간, 처리 국가(국외 이전 고지 대상).
"""

from __future__ import annotations

import asyncio
import json
import re
from collections.abc import AsyncIterator
from functools import lru_cache
from typing import Protocol

import httpx
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured


class LLMProvider(Protocol):
    name: str

    def stream(
        self, *, system: str, user: str, max_tokens: int = 1500, temperature: float = 0.7
    ) -> AsyncIterator[str]: ...


async def complete(
    provider: LLMProvider, *, system: str, user: str, max_tokens: int = 1500, temperature: float = 0.7
) -> str:
    return "".join(
        [
            chunk
            async for chunk in provider.stream(
                system=system, user=user, max_tokens=max_tokens, temperature=temperature
            )
        ]
    )


class FakeProvider:
    """프롬프트에 들어온 경험 카드만으로 결정적인 초안을 만든다. 마지막 요청을 기록해 테스트에 쓴다.
    답변 피드백 요청에는 정해진 JSON 객체를 돌려준다."""

    name = "fake"
    _EXPERIENCE = re.compile(r'<experience id="(E\d+)" title="([^"]*)">')
    _TARGET = re.compile(r"<target>(\d+)</target>")
    _TEXT = re.compile(r"<text>(.*)</text>", re.S)
    _ITEM = re.compile(r'<item id="(t\d+)"[^>]*>(.*?)</item>', re.S)
    _ANSWER = re.compile(r"<answer>\n(.*)\n</answer>", re.S)

    def __init__(self) -> None:
        self.requests: list[dict[str, str]] = []

    def _compose(self, user: str) -> str:
        if "<items>" in user:  # 이력서 번역 요청: 원문 앞에 표시만 붙여 그대로 돌려준다(자리표시자 유지)
            items = self._ITEM.findall(user)
            return "\n".join(f'<item id="{ref}">［テスト訳］{text.strip()}</item>' for ref, text in items)
        if "<candidates>" in user:  # 보관함 추천 요청: 항목마다 정해진 평가를 돌려준다
            return self._recommend(user)
        if answer := self._ANSWER.search(user):  # 답변 피드백 요청: 정해진 JSON을 돌려준다
            return self._feedback(answer.group(1))
        target = self._TARGET.search(user)
        if target:  # 분량 줄이기 요청
            text = self._TEXT.search(user)
            body = text.group(1).strip() if text else ""
            limit = int(target.group(1))
            sentences = re.split(r"(?<=[.!?다요])\s+", body)
            out = ""
            for s in sentences:
                if len(out) + len(s) + 1 > limit:
                    break
                out = f"{out} {s}".strip()
            return out or body[:limit]

        experiences = self._EXPERIENCE.findall(user)
        subject = "저 {{NAME_1}}은(는)" if "{{NAME_1}}" in user else "저는"
        if not experiences:
            return "연결된 경험이 없습니다. 경험 보관함에 경험을 추가한 뒤 다시 생성해 주세요."
        lines = [f"{subject} 맡은 일의 이유를 먼저 묻고, 작은 개선을 끝까지 밀어붙이는 사람입니다."]
        for ref, title in experiences[:3]:
            lines.append(
                f"{title} 경험에서 문제를 수치로 정의하고 "
                f"팀과 해결 방법을 합의해 결과를 만들었습니다. [{ref}]"
            )
        lines.append("입사 후에도 같은 방식으로 사용자의 불편을 데이터로 확인하며 개선하겠습니다.")
        return " ".join(lines)

    _CANDIDATE = re.compile(r'<candidate ref="(I\d+)" kind="([^"]*)"')

    def _recommend(self, user: str) -> str:
        levels = ("high", "medium", "low")
        refs = self._CANDIDATE.findall(user)
        question = 1 if '<question n="1">' in user else 0
        per_item = [
            {
                "ref": ref,
                "relevance": levels[min(index, 2)],
                "how_to_use": f"{kind} 항목을 구체적인 사례와 함께 쓰세요.",
                "question": question,
            }
            for index, (ref, kind) in enumerate(refs)
        ]
        summary = f"고른 항목 {len(refs)}개를 공고의 인재상과 기술 기준으로 살펴봤어요."
        if "{{NAME_1}}" in user:
            summary = "{{NAME_1}} 님이 " + summary
        return json.dumps(
            {
                "fit_summary": summary,
                "per_item": per_item,
                "gaps": ["공고의 우대 기술과 직접 연결되는 경험을 하나 더 고르면 좋아요."],
                "order": [ref for ref, _ in refs],
            },
            ensure_ascii=False,
        )

    def _feedback(self, answer: str) -> str:
        first = re.split(r"(?<=[.!?다요。])\s+", answer.strip(), maxsplit=1)[0][:60]
        improvements = [
            {
                "issue": "첫 문장이 문항이 묻는 내용에 바로 답하지 않아요.",
                "suggestion": "첫 문장에 핵심 답을 먼저 쓰고 경험은 그 뒤에 이어 주세요.",
                "quote": first,
            }
        ]
        if not re.search(r"\d", answer):
            improvements.append(
                {
                    "issue": "결과를 보여 주는 수치가 없어요.",
                    "suggestion": "전후 수치나 규모처럼 확인할 수 있는 결과를 덧붙여 보세요.",
                    "quote": "",
                }
            )
        result = {
            "summary": "문항에 맞는 경험을 골라 차분하게 설명했어요.",
            "strengths": ["경험을 상황과 행동 순서로 구체적으로 썼어요."],
            "improvements": improvements,
        }
        return json.dumps(result, ensure_ascii=False)

    async def stream(
        self, *, system: str, user: str, max_tokens: int = 1500, temperature: float = 0.7
    ) -> AsyncIterator[str]:
        self.requests.append({"system": system, "user": user, "max_tokens": max_tokens})
        text = self._compose(user)
        for i in range(0, len(text), 12):
            await asyncio.sleep(0)
            yield text[i : i + 12]


class FirstTokenTimeout(TimeoutError):
    """첫 글자가 정한 시간 안에 오지 않았다(모델이 멈췄거나 대기열이 길다)."""


class OpenAICompatibleProvider:
    """`/chat/completions` 스트리밍. 연결·첫 글자·전체 시간 제한을 따로 둔다.

    - connect_timeout: 서버에 닿지 못하면 빨리 포기하고 예비 경로로 넘어가게 한다(맥 미니가 꺼졌을 때 등).
    - first_token_timeout: 연결은 됐지만 첫 글자가 늦으면 포기한다. 첫 글자가 나온 뒤에는 적용하지 않는다.
    - timeout: 그 밖의 읽기·쓰기 제한(글자 사이 간격).
    """

    name = "openai_compatible"

    def __init__(
        self,
        *,
        base_url: str,
        api_key: str | None,
        model: str,
        timeout: float = 60.0,
        connect_timeout: float | None = None,
        first_token_timeout: float | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.model = model
        self.timeout = timeout
        self.connect_timeout = connect_timeout
        self.first_token_timeout = first_token_timeout
        self._transport = transport

    @staticmethod
    async def _deltas(response: httpx.Response) -> AsyncIterator[str]:
        async for line in response.aiter_lines():
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                break
            try:
                chunk = json.loads(data)
            except json.JSONDecodeError:
                continue
            choices = chunk.get("choices") or [{}]
            delta = (choices[0].get("delta") or {}).get("content")
            if delta:
                yield delta

    async def stream(
        self, *, system: str, user: str, max_tokens: int = 1500, temperature: float = 0.7
    ) -> AsyncIterator[str]:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        payload = {
            "model": self.model,
            "stream": True,
            "max_tokens": max_tokens,
            "temperature": temperature,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
        }
        timeout = httpx.Timeout(self.timeout, connect=self.connect_timeout or self.timeout)
        loop = asyncio.get_running_loop()
        deadline = loop.time() + self.first_token_timeout if self.first_token_timeout else None

        def remaining() -> float | None:
            return None if deadline is None else max(0.001, deadline - loop.time())

        async with httpx.AsyncClient(timeout=timeout, transport=self._transport) as client:
            request = client.build_request(
                "POST", f"{self.base_url}/chat/completions", json=payload, headers=headers
            )
            try:
                response = await asyncio.wait_for(client.send(request, stream=True), remaining())
            except TimeoutError as exc:
                raise FirstTokenTimeout("첫 응답이 늦어요.") from exc
            try:
                response.raise_for_status()
                deltas = self._deltas(response)
                try:
                    # 첫 글자를 기다리는 동안만 시간 제한을 건다(내보내기 전에 받아 둔다).
                    first = await asyncio.wait_for(anext(deltas, None), remaining())
                except TimeoutError as exc:
                    raise FirstTokenTimeout("첫 글자가 늦어요.") from exc
                if first is None:
                    return
                yield first
                async for delta in deltas:
                    yield delta
            finally:
                await response.aclose()


@lru_cache(maxsize=1)
def get_provider() -> LLMProvider:
    kind = settings.INTRO_LLM_PROVIDER
    if kind == "fake":
        return FakeProvider()
    if kind == "openai_compatible":
        if not (settings.INTRO_LLM_BASE_URL and settings.INTRO_LLM_MODEL):
            raise ImproperlyConfigured("INTRO_LLM_BASE_URL과 INTRO_LLM_MODEL을 설정하세요.")
        return OpenAICompatibleProvider(
            base_url=settings.INTRO_LLM_BASE_URL,
            api_key=settings.INTRO_LLM_API_KEY,
            model=settings.INTRO_LLM_MODEL,
        )
    raise ImproperlyConfigured(f"알 수 없는 INTRO_LLM_PROVIDER: {kind}")
