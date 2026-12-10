"""경험 근거 찾기: 문항·공고에 맞는 경험을 골라 초안 프롬프트에 넣는다(RAG의 '찾기' 단계).

지식마다 넣는 방법이 다르다(docs/design/ai-pipeline.md).
- 사이트 양식 값(분량·항목·파일 형식): 표에서 id로 바로 조회한다(TAG, intro.formspec.registry).
- 사이트 기준·문항 유형 안내: 작고 잘 안 바뀌어 프롬프트 맨 앞에 통째로 넣는다(CAG, intro.formspec.context).
- 사용자의 경험: 사람마다 수십~수백 개이고 문항마다 맞는 것이 달라 **검색**한다(이 모듈).

찾는 법
1. 질의: 문항 글 + 공고의 직무·인재상·필수/우대 기술(필수 기술은 두 배 무게) + 문항 유형 신호
   (협업 문항이면 '팀·조율·갈등'처럼 근거 글에 자주 나오는 낱말, 무게 0.5).
2. 키워드 점수: BM25. 낱말(영문·숫자, `C++`·`Next.js`는 그대로)과 한중일 글자 2-gram을 함께 쓴다.
   2-gram이라 조사·어미가 붙어도("협업을", "협업했습니다") 잡히고, 흔한 조각은 IDF가 낮아 거의 0이 된다.
3. 의미 점수(선택): INTRO_EMBED_URL이 있으면 OpenAI 호환 /embeddings로 벡터 코사인 유사도를 구한다
   (예: 맥 미니의 Ollama `bge-m3`). 개인정보를 가린 글만 보내고, 벡터는 이 프로세스 메모리에만 잠깐 둔다.
4. 합치기: 두 순위를 RRF(1/(60+순위))로 더한다. 의미 검색이 꺼졌거나 실패하면 키워드 점수만 쓴다.
5. 다양성: 다른 문항에서 이미 쓴 경험(avoid)은 점수를 낮추고,
   거의 같은 글(2-gram 겹침 0.8 이상)은 하나만 남긴다.
6. 신호가 하나도 없으면(모든 점수 0) 받은 순서(이력서 먼저)를 그대로 쓴다. 맞는 경험이 3개보다 적으면
   점수 0인 경험을 받은 순서대로 3개까지만 채운다(관련 없는 경험으로 프롬프트를 늘리지 않는다).

결과에는 왜 골랐는지(공고의 기술·인재상 낱말 중 경험 글에 들어 있던 것)를 붙여 화면이 근거로 보여 준다.
경험 글과 문항 글은 저장하지 않고 로그에도 남기지 않는다(개수와 방식만).
"""

from __future__ import annotations

import hashlib
import logging
import math
import threading
import unicodedata
from collections import Counter, OrderedDict
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Protocol

import httpx
import regex
from django.conf import settings

logger = logging.getLogger(__name__)

K1 = 1.2  # BM25: 낱말이 여러 번 나올 때 점수가 늘어나는 정도
B = 0.75  # BM25: 긴 글을 얼마나 깎을지
RRF_K = 60  # 순위 합치기 상수(일반적인 값)
QUESTION_WEIGHT = 1.5  # 문항 글이 가장 무겁다
HINT_WEIGHT = 0.75  # 문항 유형 신호는 보조
SKILL_TYPES = frozenset({"competency", "self_pr", "motivation", "goals", "cover_letter"})
AVOID_PENALTY = 0.25  # 다른 문항에서 이미 쓴 경험은 점수를 1/4로(훨씬 잘 맞으면 그래도 앞에 온다)
DUPLICATE = 0.8  # 2-gram 자카드 유사도가 이 이상이면 같은 경험으로 본다
MAX_REASONS = 3
MIN_FILL = 3  # 맞는 경험이 이보다 적으면, 점수 0인 경험을 받은 순서대로 이만큼까지 채운다
EMBED_BATCH = 32
EMBED_CACHE = 4096

# 낱말: 영문·숫자로 시작하고, 안쪽의 + # . 는 살린다(C++, C#, Next.js, 4.2).
_WORD = regex.compile(r"[\p{Latin}\p{N}](?:[\p{Latin}\p{N}+#.]*[\p{Latin}\p{N}+#])?")
_CJK_RUN = regex.compile(r"[\p{Hangul}\p{Han}\p{Hiragana}\p{Katakana}ー]+")
_SPLIT = regex.compile(r"[\s\p{P}\p{S}]+")
_COMPACT = regex.compile(r"[\s\p{P}\p{S}_]+")
_ATTACHED = regex.compile(r"[\p{L}\p{N}+#.]")


def _words(text: str) -> tuple[str, ...]:
    return tuple(text.split())


# 영어 기능어와, 한국어·일본어 문장 끝·조사에서 흔히 나오는 2-gram. 사람 수가 적으면(경험 2~3개)
# IDF만으로는 흔한 조각을 충분히 깎지 못해서 따로 뺀다.
_STOP = frozenset(
    _words(
        """a an and are as at be by for from has have i in is it its my of on or our that the their this to
        we were with you your about into over than then them they will would can could
        니다 습니 했습 하였 였습 합니 입니 있습 었습 됩니 되었 에서 으로 하고 하는 했다 이다 있는
        하여 하게 에게 부터 까지 통해 위해 대한 대해 그리고 하지 않았 것을 것이 무엇 어떤
        주십 십시 시오 해주 주세 세요 です ます した して ある いる こと ため よう から まし ませ ください"""
    )
)

# 문항 유형(intro.formspec의 question_types id) → 근거 글에 자주 나오는 낱말. 질의를 넓히는 보조 신호.
HINTS: dict[str, tuple[str, ...]] = {
    "motivation": (),
    "growth": ("계기", "배운", "처음", "きっかけ", "成長"),
    "strengths": ("강점", "습관", "피드백", "強み"),
    "goals": (),
    "competency": ("구현", "설계", "개발", "개선", "성과", "도입", "実装", "設計", "改善"),
    "challenge": ("문제", "원인", "해결", "실패", "극복", "개선", "課題", "解決", "失敗"),
    "teamwork": _words("팀 협업 소통 조율 갈등 합의 역할 회의 チーム 協力 調整 team"),
    "self_pr": ("강점", "성과", "強み", "成果"),
    "gakuchika": _words("동아리 학회 학생 대학 수업 연구 공모전 サークル 研究 ゼミ アルバイト"),
    "cover_letter": (),
}

# 인재상 문구에서 이유로 보여 줄 낱말을 고를 때 떼어 내는 끝(긴 것부터)과, 이유로 쓰기엔 너무 일반적인 낱말.
_ENDINGS = _words(
    "에서는 으로써 으로서 적으로 에서 에게 으로 부터 까지 처럼 보다 하는 하고 하며 하게 적인"
    " 의 을 를 이 가 은 는 에 로 과 와 도 만 한"
)
_GENERIC = frozenset(_words("사람 인재 분 자세 역량 능력 人 人材 方 person people who"))
QUESTION_GENERIC = frozenset(
    _words(
        "경험 내용 사례 본인 자신 구체적 구체 서술 작성 기술 이유 무엇 어떻게 관련 과정"
        " 당시 상황 결과 방법 노력 계기 생각 지원자 자기소개 자유 형식 글자 이내"
        " 분량 최대 공백 포함 本人 経験 内容 理由 具体的 記述"
        " describe experience example please tell time"
    )
)
# 이유로 쓰기 어려운 끝: 동사 줄기("파고드"), 연결형("맞추며", "통해서"), 부사("끝까지").
_VERB_ENDINGS = _words("하 되 드 들 며 고 게 서 면 지 던 도록 려 요 오 다")
_ADVERB_ENDINGS = _words("까지 부터 처럼")


def normalize(text: str) -> str:
    return unicodedata.normalize("NFKC", text or "").lower()


def compact(text: str) -> str:
    """비교용: NFKC, 소문자, 띄어쓰기·기호 제거."""
    return _COMPACT.sub("", normalize(text))


def tokens(text: str) -> list[str]:
    """검색 낱말: 영문·숫자 낱말 + 한중일 글자 2-gram(한 글자짜리 낱말은 그대로)."""
    text = normalize(text)
    out = [word for word in _WORD.findall(text) if word not in _STOP]
    for match in _CJK_RUN.finditer(text):
        run = match.group()
        if len(run) == 1:
            # 한 글자 낱말("팀", "앱")은 앞뒤가 띄어쓰기·기호일 때만 쓴다.
            # "Next.js와", "4.2초"처럼 붙은 조사·단위는 뺀다.
            before = text[match.start() - 1] if match.start() else " "
            after = text[match.end()] if match.end() < len(text) else " "
            if not _ATTACHED.match(before) and not _ATTACHED.match(after):
                out.append(run)
            continue
        out.extend(gram for gram in (run[i : i + 2] for i in range(len(run) - 1)) if gram not in _STOP)
    return out


def _grams(text: str) -> set[str]:
    folded = compact(text)
    return {folded[i : i + 2] for i in range(len(folded) - 1)}


def jaccard(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


@dataclass(frozen=True)
class Candidate:
    """검색 대상 경험 하나. text는 제목을 뺀 본문(상황·과제·행동·결과 등)."""

    id: str
    title: str
    text: str

    def document(self) -> str:
        return f"{self.title}\n{self.text}"


@dataclass(frozen=True)
class Query:
    question: str
    role: str = ""
    talent: tuple[str, ...] = ()
    required: tuple[str, ...] = ()
    preferred: tuple[str, ...] = ()
    question_type: str | None = None

    def weights(self) -> dict[str, float]:
        """질의 낱말 → 무게. 같은 낱말이 여러 곳에서 나오면 가장 큰 무게를 쓴다.

        문항 글이 가장 무겁다. 공고 전체에 걸린 신호(기술·인재상)는 문항 유형에 따라 무게가 다르다:
        직무 역량·지원 동기처럼 기술이 중심인 문항은 기술을, 협업·어려움 극복처럼 이야기가 중심인 문항은
        인재상을 더 본다.
        """
        skills_first = self.question_type in SKILL_TYPES
        story = self.question_type is not None and not skills_first
        required = 0.5 if story else (1.5 if skills_first else 1.0)
        preferred = 0.25 if story else (1.0 if skills_first else 0.5)
        talent = 1.0 if story else 0.75
        weights: dict[str, float] = {}

        def add(text: str, weight: float) -> None:
            for token in tokens(text):
                weights[token] = max(weights.get(token, 0.0), weight)

        add(without_generic(self.question), QUESTION_WEIGHT)
        add(self.role, 0.5)
        for text in self.talent:
            add(text, talent)
        for text in self.required:
            add(text, required)
        for text in self.preferred:
            add(text, preferred)
        for text in HINTS.get(self.question_type or "", ()):
            add(text, HINT_WEIGHT)
        return weights

    def text(self) -> str:
        """의미 검색에 보내는 질의 글."""
        parts = [self.question, self.role, " ".join(self.talent), " ".join(self.required + self.preferred)]
        return "\n".join(part for part in parts if part)

    def reason_terms(self) -> list[tuple[str, str]]:
        """(보여 줄 이름, 비교용 글) — 필수 기술 → 문항 낱말 → 우대 기술 → 인재상 낱말 → 문항 유형 신호."""
        terms: list[tuple[str, str]] = []
        seen: set[str] = set()

        def add(label: str) -> None:
            key = compact(label)
            if len(key) >= 2 and key not in seen:
                seen.add(key)
                terms.append((label.strip(), key))

        for skill in self.required:
            add(skill)
        for word in content_words(self.question, QUESTION_GENERIC):
            add(word)
        for skill in self.preferred:
            add(skill)
        for phrase in self.talent:
            for word in content_words(phrase, _GENERIC):
                add(word)
        for hint in HINTS.get(self.question_type or "", ()):
            add(hint)
        return terms


def without_generic(question: str) -> str:
    """문항에서 '경험을', '서술해'처럼 어느 문항에나 있는 낱말을 뺀다. 남은 낱말은 활용형 그대로 둔다."""
    kept = [
        word
        for word in _SPLIT.split(normalize(question))
        if word and word not in QUESTION_GENERIC and _strip_particle(word) not in QUESTION_GENERIC
    ]
    return " ".join(kept)


def content_words(text: str, generic: frozenset[str]) -> list[str]:
    """이유로 보여 줄 낱말: 조사·'하는' 같은 끝을 떼고, 동사·부사처럼 끝나는 말과 너무 일반적인 말은 뺀다."""
    words: list[str] = []
    for word in _SPLIT.split(normalize(text)):
        if word.endswith(_ADVERB_ENDINGS):
            continue
        stem = _strip_particle(word)
        if len(stem) >= 2 and stem not in generic and not stem.endswith(_VERB_ENDINGS):
            words.append(stem)
    return words


def _strip_particle(word: str) -> str:
    for ending in _ENDINGS:
        if word.endswith(ending) and len(word) - len(ending) >= 2:
            return word[: -len(ending)]
    return word


@dataclass(frozen=True)
class Hit:
    id: str
    score: float
    reasons: tuple[str, ...]


@dataclass(frozen=True)
class Retrieval:
    hits: list[Hit]
    mode: str  # "hybrid"(키워드+의미) | "keyword" | "order"(신호 없음, 받은 순서)

    @property
    def ids(self) -> list[str]:
        return [hit.id for hit in self.hits]


class Embedder(Protocol):
    name: str

    def embed(self, texts: Sequence[str]) -> list[list[float]]: ...


def bm25(weights: dict[str, float], documents: Sequence[list[str]]) -> list[float]:
    """Okapi BM25(Lucene IDF). 질의 낱말마다 무게를 곱한다."""
    count = len(documents)
    if not count or not weights:
        return [0.0] * count
    lengths = [len(doc) for doc in documents]
    average = (sum(lengths) / count) or 1.0
    frequencies = [Counter(doc) for doc in documents]
    df = Counter(term for freq in frequencies for term in freq if term in weights)
    scores: list[float] = []
    for freq, length in zip(frequencies, lengths, strict=True):
        score = 0.0
        for term, weight in weights.items():
            tf = freq.get(term, 0)
            if not tf:
                continue
            idf = math.log(1 + (count - df[term] + 0.5) / (df[term] + 0.5))
            score += weight * idf * tf * (K1 + 1) / (tf + K1 * (1 - B + B * length / average))
        scores.append(score)
    return scores


def _ranks(scores: Sequence[float], *, positive_only: bool) -> dict[int, int]:
    order = sorted(range(len(scores)), key=lambda i: (-scores[i], i))
    return {index: rank for rank, index in enumerate(order, 1) if not positive_only or scores[index] > 0}


def _dense(query: Query, candidates: Sequence[Candidate], embedder: Embedder, mask) -> list[float] | None:
    texts = [mask(query.text())] + [mask(candidate.document()) for candidate in candidates]
    try:
        vectors = embedder.embed(texts)
    except Exception as exc:  # 의미 검색은 보조 신호라 실패해도 키워드 검색으로 계속한다
        logger.warning("의미 검색을 건너뜀(%s): %s", embedder.name, type(exc).__name__)
        return None
    if len(vectors) != len(texts):
        logger.warning("의미 검색을 건너뜀(%s): 벡터 개수가 다름", embedder.name)
        return None
    head = vectors[0]
    return [sum(a * b for a, b in zip(head, vector, strict=False)) for vector in vectors[1:]]


def retrieve(
    query: Query,
    candidates: Sequence[Candidate],
    *,
    limit: int,
    avoid: frozenset[str] = frozenset(),
    embedder: Embedder | None = None,
    mask: Callable[[str], str] | None = None,
) -> Retrieval:
    """후보 가운데 질의에 맞는 경험을 limit개까지 고른다. 후보 순서는 '신호가 없을 때의 기본 순서'다."""
    if not candidates or limit <= 0:
        return Retrieval([], "order")
    documents = [tokens(candidate.document()) for candidate in candidates]
    lexical = bm25(query.weights(), documents)
    dense = _dense(query, candidates, embedder, mask or (lambda text: text)) if embedder else None

    if dense is not None:
        mode = "hybrid"
        fused = [0.0] * len(candidates)
        for ranks in (_ranks(lexical, positive_only=True), _ranks(dense, positive_only=False)):
            for index, rank in ranks.items():
                fused[index] += 1 / (RRF_K + rank)
    elif any(score > 0 for score in lexical):
        mode, fused = "keyword", list(lexical)
    else:
        # 신호가 없으면 받은 순서 그대로. 피할 항목만 뒤로 보낸다.
        mode, fused = "order", [float(len(candidates) - i) for i in range(len(candidates))]

    scored = [
        (score * (AVOID_PENALTY if candidate.id in avoid else 1.0), index)
        for index, (candidate, score) in enumerate(zip(candidates, fused, strict=True))
    ]
    scored.sort(key=lambda row: (-row[0], row[1]))

    reason_terms = query.reason_terms()
    picked: list[Hit] = []
    picked_grams: list[set[str]] = []
    for score, index in scored:
        if score <= 0 and len(picked) >= MIN_FILL:
            break  # 맞는 경험이 충분하면 관련 없는 경험으로 프롬프트를 늘리지 않는다
        candidate = candidates[index]
        grams = _grams(candidate.document())
        if any(jaccard(grams, other) >= DUPLICATE for other in picked_grams):
            continue
        folded = compact(candidate.document())
        reasons = tuple(label for label, key in reason_terms if key in folded)[:MAX_REASONS]
        picked.append(Hit(candidate.id, round(score, 6), reasons))
        picked_grams.append(grams)
        if len(picked) == limit:
            break
    return Retrieval(picked, mode)


class _VectorCache:
    """(모델, 글의 해시) → 단위 벡터. 프로세스 메모리에만 두고 오래된 것부터 버린다."""

    def __init__(self, size: int) -> None:
        self.size = size
        self.data: OrderedDict[str, list[float]] = OrderedDict()
        self.lock = threading.Lock()

    @staticmethod
    def key(model: str, text: str) -> str:
        return hashlib.sha256(f"{model}\0{text}".encode()).hexdigest()

    def get(self, key: str) -> list[float] | None:
        with self.lock:
            vector = self.data.get(key)
            if vector is not None:
                self.data.move_to_end(key)
            return vector

    def put(self, key: str, vector: list[float]) -> None:
        with self.lock:
            self.data[key] = vector
            self.data.move_to_end(key)
            while len(self.data) > self.size:
                self.data.popitem(last=False)

    def clear(self) -> None:
        with self.lock:
            self.data.clear()


CACHE = _VectorCache(EMBED_CACHE)


def unit(vector: Sequence[float]) -> list[float]:
    norm = math.sqrt(sum(value * value for value in vector)) or 1.0
    return [value / norm for value in vector]


class OpenAICompatibleEmbedder:
    """OpenAI 호환 POST {url}/embeddings(OpenAI·Ollama·vLLM·LM Studio 등). 캐시에 없는 글만 보낸다."""

    def __init__(self, url: str, model: str, api_key: str = "", timeout: float = 8.0, transport=None) -> None:
        self.url = url.rstrip("/")
        self.model = model
        self.api_key = api_key
        self.timeout = timeout
        self.transport = transport  # 테스트용 httpx.MockTransport
        self.name = f"embeddings:{model}"

    def embed(self, texts: Sequence[str]) -> list[list[float]]:
        keys = [CACHE.key(self.model, text) for text in texts]
        found = {key: CACHE.get(key) for key in keys}
        missing = [(key, text) for key, text in zip(keys, texts, strict=True) if found[key] is None]
        if missing:
            headers = {"Authorization": f"Bearer {self.api_key}"} if self.api_key else {}
            with httpx.Client(timeout=self.timeout, transport=self.transport) as client:
                for start in range(0, len(missing), EMBED_BATCH):
                    batch = missing[start : start + EMBED_BATCH]
                    response = client.post(
                        f"{self.url}/embeddings",
                        json={"model": self.model, "input": [text for _, text in batch]},
                        headers=headers,
                    )
                    response.raise_for_status()
                    rows = sorted(response.json()["data"], key=lambda row: row["index"])
                    if len(rows) != len(batch):
                        raise ValueError("embedding count mismatch")
                    for (key, _), row in zip(batch, rows, strict=True):
                        vector = unit([float(value) for value in row["embedding"]])
                        CACHE.put(key, vector)
                        found[key] = vector
        return [found[key] or [] for key in keys]


def get_embedder() -> Embedder | None:
    """INTRO_EMBED_URL이 있을 때만 의미 검색을 쓴다."""
    url = getattr(settings, "INTRO_EMBED_URL", None)
    if not url:
        return None
    return OpenAICompatibleEmbedder(
        url,
        settings.INTRO_EMBED_MODEL or "bge-m3",
        settings.INTRO_EMBED_API_KEY or "",
        settings.INTRO_EMBED_TIMEOUT,
    )
