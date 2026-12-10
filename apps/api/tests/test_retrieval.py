"""경험 근거 찾기(intro.ai.retrieval): 낱말 나누기, BM25, 문항 유형별 무게, 의미 검색 합치기, 캐시."""

import json

import httpx
import pytest

from intro.ai import retrieval
from intro.ai.retrieval import (
    CACHE,
    HINTS,
    Candidate,
    OpenAICompatibleEmbedder,
    Query,
    bm25,
    get_embedder,
    retrieve,
    tokens,
    without_generic,
)
from intro.formspec.registry import question_types


def test_tokens_keep_tech_words_and_split_cjk_into_bigrams():
    got = tokens("Next.js와 C++로 협업했습니다. 4.2초, 팀 리더 チーム")
    assert {"next.js", "c++", "4.2", "협업", "팀", "리더", "チー", "ーム"} <= set(got)
    assert "와" not in got and "로" not in got and "초" not in got  # 붙은 조사·단위는 빼고
    assert "니다" not in got and "습니" not in got  # 흔한 문장 끝은 뺀다


def test_bm25_prefers_documents_with_rare_query_terms():
    docs = [tokens("React 가상 스크롤"), tokens("손님 응대"), tokens("React 협업")]
    scores = bm25({"react": 1.0, "협업": 1.0}, docs)
    assert scores[2] > scores[0] > scores[1] == 0
    assert bm25({}, docs) == [0.0, 0.0, 0.0]


def test_generic_question_words_do_not_count():
    assert without_generic("협업 과정에서 갈등을 조율한 경험을 서술해 주세요.").split()[:3] == [
        "협업",
        "갈등을",
        "조율한",
    ]


def test_question_type_decides_whether_skills_or_talent_weigh_more():
    base = {"question": "문항", "talent": ("끈기 있는 사람",), "required": ("React",)}
    skills = Query(**base, question_type="competency").weights()
    story = Query(**base, question_type="teamwork").weights()
    assert skills["react"] == 1.5 and story["react"] == 0.5
    assert story["끈기"] == 1.0 and skills["끈기"] == 0.75
    assert story["갈등"] == retrieval.HINT_WEIGHT  # 협업 문항은 근거 글에 흔한 낱말로 질의를 넓힌다


def test_hint_table_matches_the_question_types():
    assert set(HINTS) == {item["id"] for item in question_types()}


CANDIDATES = [
    Candidate("perf", "대시보드 성능 개선", "React 가상 스크롤로 4.2초를 1.6초로"),
    Candidate("hack", "교내 해커톤", "기획 방향이 달라 생긴 갈등을 회의로 조율"),
    Candidate("cafe", "카페 아르바이트", "손님 응대와 재고 정리"),
    Candidate("club", "동아리 회장", "팀원들과 협업해 행사 운영"),
    Candidate("note", "자격증", "정보처리기사 취득"),
]
TEAMWORK = Query(
    question="협업 과정에서 갈등을 조율한 경험을 쓰세요.",
    talent=("동료와 기준을 맞추며 협업하는 사람",),
    required=("React",),
    question_type="teamwork",
)


def test_retrieve_ranks_by_fit_and_explains_why():
    found = retrieve(TEAMWORK, CANDIDATES, limit=6)
    assert found.mode == "keyword"
    assert found.ids[:2] == ["hack", "club"]
    assert found.ids == ["hack", "club", "perf"]  # 맞는 경험이 3개면 상관없는 경험은 넣지 않는다
    reasons = {hit.id: hit.reasons for hit in found.hits}
    assert reasons["hack"][:2] == ("갈등", "조율") and reasons["perf"] == ("React",)


def test_retrieve_fills_up_to_three_when_few_fit():
    found = retrieve(Query(question="React를 쓴 경험"), CANDIDATES, limit=6)
    assert found.ids[0] == "perf" and len(found.ids) == retrieval.MIN_FILL
    assert found.ids[1:] == ["hack", "cafe"]  # 나머지는 받은 순서대로


def test_retrieve_keeps_given_order_without_any_signal_and_moves_avoided_down():
    query = Query(question="우리 회사에 지원한 이유")
    assert retrieve(query, CANDIDATES, limit=3).mode == "order"
    assert retrieve(query, CANDIDATES, limit=3).ids == ["perf", "hack", "cafe"]
    assert retrieve(query, CANDIDATES, limit=3, avoid=frozenset({"perf"})).ids == ["hack", "cafe", "club"]


def test_retrieve_drops_near_duplicates():
    twins = [*CANDIDATES[:2], Candidate("hack2", "교내 해커톤", "기획 방향이 달라 생긴 갈등을 회의로 조율!")]
    assert retrieve(TEAMWORK, twins, limit=6).ids == ["hack", "perf"]


class FakeEmbedder:
    name = "fake"

    def __init__(self, vectors=None, fail=False):
        self.vectors, self.fail, self.seen = vectors or {}, fail, []

    def embed(self, texts):
        if self.fail:
            raise httpx.ConnectError("down")
        self.seen.extend(texts)
        return [self.vectors.get(text.split("\n")[0], [0.0, 1.0]) for text in texts]


def test_hybrid_mode_adds_semantic_rank_with_rrf():
    # 의미 검색이 '자격증'을 문항과 가장 가깝다고 보면, 키워드 점수가 없어도 후보에 들어온다
    embedder = FakeEmbedder({TEAMWORK.question: [1.0, 0.0], "자격증": [1.0, 0.0], "교내 해커톤": [0.9, 0.1]})
    found = retrieve(TEAMWORK, CANDIDATES, limit=4, embedder=embedder)
    assert found.mode == "hybrid"
    assert found.ids[0] == "hack" and "note" in found.ids


def test_semantic_search_failure_falls_back_to_keywords_and_masks_text():
    assert retrieve(TEAMWORK, CANDIDATES, limit=3, embedder=FakeEmbedder(fail=True)).mode == "keyword"
    embedder = FakeEmbedder()
    hide = lambda text: text.replace("해커톤", "***")  # noqa: E731
    retrieve(TEAMWORK, CANDIDATES, limit=3, embedder=embedder, mask=hide)
    assert embedder.seen and not any("해커톤" in text for text in embedder.seen)


def test_openai_compatible_embedder_batches_normalizes_and_caches(settings):
    CACHE.clear()
    calls = []

    def handler(request):
        payload = json.loads(request.content)
        calls.append((request.url.path, request.headers.get("authorization"), payload))
        data = [{"index": i, "embedding": [3.0, 4.0]} for i, _ in enumerate(payload["input"])]
        return httpx.Response(200, json={"data": data})

    embedder = OpenAICompatibleEmbedder(
        "http://embed.test/v1/", "bge-m3", "secret", transport=httpx.MockTransport(handler)
    )
    texts = [f"경험 {n}" for n in range(retrieval.EMBED_BATCH + 3)]
    vectors = embedder.embed(texts)
    assert len(calls) == 2 and calls[0][0] == "/v1/embeddings" and calls[0][1] == "Bearer secret"
    assert calls[0][2]["model"] == "bge-m3" and len(calls[0][2]["input"]) == retrieval.EMBED_BATCH
    assert vectors[0] == pytest.approx([0.6, 0.8])  # 단위 벡터로 맞춘다
    embedder.embed(texts[:5])
    assert len(calls) == 2  # 같은 글은 메모리 캐시에서


def test_embedder_is_off_without_url(settings):
    settings.INTRO_EMBED_URL = None
    assert get_embedder() is None
    settings.INTRO_EMBED_URL = "http://127.0.0.1:11434/v1"
    assert get_embedder().name == "embeddings:bge-m3"
