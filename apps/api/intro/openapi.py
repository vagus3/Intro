"""OpenAPI 문서 공통 조각: 태그, API 설명, 공용 오류 스키마, 작업별 오류 응답 도우미.

이 모듈은 문서만 만든다. 뷰 로직, URL, response= 선언은 여기서 바꾸지 않는다.
"""

from __future__ import annotations

from copy import deepcopy

from pydantic import BaseModel, ConfigDict, Field

from intro.ai import draft
from intro.ai import recommend as rec
from intro.ai.feedback import ITEM_CHARS as FEEDBACK_ITEM_CHARS
from intro.ai.feedback import MAX_IMPROVEMENTS, MAX_STRENGTHS, QUOTE_CHARS, SUGGESTION_CHARS, SUMMARY_CHARS
from intro.ai.recommend import FIT_CHARS, GAP_CHARS, HOW_CHARS, MAX_GAPS
from intro.ai.recommend import MAX_ITEMS as RECOMMEND_MAX_ITEMS
from intro.ai.recommend import MAX_TOTAL_CHARS as RECOMMEND_MAX_TOTAL
from intro.ai.views import (
    FEEDBACK_MAX_ANSWER,
    FEEDBACK_MAX_KEYWORD,
    FEEDBACK_MAX_KEYWORDS,
    FEEDBACK_MAX_LABEL,
    FEEDBACK_MAX_LIMIT,
    FEEDBACK_MAX_NAME,
    FEEDBACK_MAX_QUESTION,
    MAX_ITEM_CHARS,
)
from intro.ai.views import MAX_ITEMS as TRANSLATE_MAX_ITEMS
from intro.ai.views import MAX_TOTAL_CHARS as TRANSLATE_MAX_TOTAL
from intro.applications.schemas import Counts, LimitStatus
from intro.applications.stream import MAX_EXPERIENCES

TAG_ACCOUNT = "계정"
TAG_RESUME = "이력서"
TAG_BANK = "경험 보관함"
TAG_EXPERIENCE = "경험 카드"
TAG_APPLICATION = "지원서·답변"
TAG_AI = "AI"
TAG_PUSH = "푸시 알림"
TAG_SUPPORT = "고객센터"
TAG_BILLING = "구독·결제"
TAG_FORMS = "사이트 양식 기준"

API_TAGS = [
    {"name": TAG_ACCOUNT, "description": "로그인한 계정 정보, AI 학습 동의, 내 데이터 내보내기와 탈퇴."},
    {
        "name": TAG_RESUME,
        "description": "한국어 원본(source)과 일본어판(ja) 이력서 문서. version으로 동시 저장을 막습니다.",
    },
    {
        "name": TAG_BANK,
        "description": "직접 추가한 보관함 항목(items)과 공고별 이력서(variants)를 문서 단위로 저장합니다.",
    },
    {
        "name": TAG_EXPERIENCE,
        "description": "AI 초안 생성에 쓰이는 STAR(상황·과제·행동·결과) 경험 카드입니다.",
    },
    {
        "name": TAG_APPLICATION,
        "description": "지원 공고와 문항, 답변 본문과 버전 이력, 글자수 계산 유틸리티.",
    },
    {
        "name": TAG_AI,
        "description": (
            "LLM을 쓰는 기능: 답변 초안 생성(스트림), 이력서 번역, 답변 피드백, 보관함 추천. "
            "초안 생성 결과만 답변 버전(AI)으로 저장하고, 나머지는 저장하지 않습니다."
        ),
    },
    {
        "name": TAG_PUSH,
        "description": "웹 푸시 구독 등록·해제와 공개 키 조회.",
    },
    {
        "name": TAG_SUPPORT,
        "description": "고객 문의 접수와 내 문의·답변 조회. 운영자 답변은 Django 관리자에서 합니다.",
    },
    {
        "name": TAG_BILLING,
        "description": (
            "요금제(Free·Lite·Frontier), 토스페이먼츠 결제·자동 갱신, 휴대폰 본인확인, 환불, "
            "내 등급과 AI 사용량. "
            "오류 본문에는 `detail`과 함께 `code`가 있습니다. 설계: docs/design/billing.md."
        ),
    },
    {
        "name": TAG_FORMS,
        "description": (
            "채용 사이트마다 지원 방식·이름 칸·지원서 항목·분량 세는 기본값. "
            "AI 초안에도 같은 기준을 넣습니다. 설계: docs/design/site-forms.md."
        ),
    },
]

API_DESCRIPTION = """자소서 멀티 플랫폼 백엔드 API입니다. 모든 경로는 `/api/v1` 아래에 있습니다.

## 인증
- 로그인은 세션 쿠키(`sessionid`)로 합니다. 로그인·가입·로그아웃은 allauth headless API를 씁니다. 예:
`/_allauth/browser/v1/auth/login`, `/_allauth/browser/v1/auth/signup`, 현재 세션
`/_allauth/browser/v1/auth/session`.
- 상태를 바꾸는 요청(POST·PUT·PATCH·DELETE)은 `X-CSRFToken` 헤더에 `csrftoken` 쿠키 값을 넣어야 합니다.
없거나 다르면 403 `CSRF check Failed`.
- 로그인하지 않았으면 401 `Unauthorized`.
- 데이터 내보내기와 탈퇴는 최근 5분 안에 재인증한 뒤에만 됩니다. 아니면 401 `reauthentication_required`.
재인증은 `/_allauth/browser/v1/auth/reauthenticate`입니다.

## 오류 형식
- 대부분의 오류는 `{"detail": "..."}` 입니다.
- 입력 검증 실패(422)는 `detail`이 항목별 오류 목록(`loc`, `msg`, `type`)이거나 문자열입니다.
- 직접 만든 오류 코드: `version_conflict`(409), `owner_mismatch`(401), `reauthentication_required`(401).

## 동시 저장 (version)
- 이력서와 보관함 문서는 `version`을 함께 보냅니다. 문서가 아직 없으면 0입니다.
- 저장에 성공하면 `version`이 1 올라갑니다. 보낸 값이 서버 값과 다르면 409 `version_conflict`이며, 다시
불러온 뒤 저장해야 합니다.
- 헤더 `X-Intro-Owner`(선택)에 계정 ID를 넣었는데 현재 로그인 계정과 다르면 401 `owner_mismatch`입니다.

## AI 사용 한도
- 초안 생성, 이력서 번역, 답변 피드백, 보관함 추천은 한도를 함께 씁니다.
- 등급 한도: Free 하루 5회, Lite·Frontier 시간당 60회·하루 300회. 넘으면 429이고 본문에
`code`(`daily_limit` 또는 `hourly_limit`)와 `plan`이 있습니다. 등급 한도는 결제를 켠 뒤에만 적용합니다.
- 안전 한도: 등급과 상관없이 계정마다 시간당 `INTRO_AI_RATE_LIMIT_PER_HOUR`(기본 120회).
- 지금 등급과 사용량은 `GET /api/v1/billing/me`로 봅니다.

## 개인정보
- 이력서, 보관함, 공고 본문은 서버에서 암호화해 저장합니다. AI에 보내기 전에는 이름과 연락처 같은 값을
가립니다. 자세한 내용은 `docs/01-security.md`를 보세요.
"""

SHARED_SCHEMAS: dict = {
    "ErrorDetail": {
        "title": "ErrorDetail",
        "type": "object",
        "properties": {
            "detail": {
                "type": "string",
                "description": "오류 설명 문장 또는 오류 코드(version_conflict, owner_mismatch 등).",
            }
        },
        "required": ["detail"],
    },
    "ValidationErrorResponse": {
        "title": "ValidationErrorResponse",
        "type": "object",
        "properties": {
            "detail": {
                "anyOf": [
                    {"type": "string"},
                    {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "loc": {"type": "array", "items": {"type": ["string", "integer"]}},
                                "msg": {"type": "string"},
                                "type": {"type": "string"},
                            },
                            "required": ["loc", "msg", "type"],
                        },
                    },
                ],
                "description": "검증 오류 목록 또는 한 문장 설명.",
            }
        },
        "required": ["detail"],
    },
}

# 작업별 오류 항목: (상태 코드, 설명). 422는 검증 응답 스키마, 나머지는 detail 스키마를 쓴다.
ErrorItem = tuple[int, str]

UNAUTHORIZED: ErrorItem = (
    401,
    '로그인하지 않았거나 세션이 만료됨. 본문 `{"detail": "Unauthorized"}`.',
)
CSRF_FAILED: ErrorItem = (
    403,
    '상태를 바꾸는 요청에서 `X-CSRFToken` 헤더가 없거나 `csrftoken` 쿠키 값과 다름. 본문 `{"detail": "CSRF '
    'check Failed"}`.',
)
REAUTH: ErrorItem = (
    401,
    "로그인하지 않음(본문 `Unauthorized`) 또는 최근 5분 안에 재인증하지 않음(본문 "
    "`reauthentication_required`).",
)
INVALID_ID: ErrorItem = (422, "경로의 ID가 UUID 형식이 아님.")
RATE_LIMITED: ErrorItem = (429, "저장 요청이 분당 한도를 넘음(계정별 분당 120회). 잠시 후 다시 시도.")
OWNER_MISMATCH: ErrorItem = (
    401,
    'X-Intro-Owner 헤더의 계정 ID가 현재 로그인 계정과 다름. 본문 `{"detail": "owner_mismatch"}`.',
)
VERSION_CONFLICT: ErrorItem = (
    409,
    '보낸 version이 서버 값과 다름. 본문 `{"detail": "version_conflict"}`. 다시 불러온 뒤 저장.',
)


def docs(*items: ErrorItem, parameters: list[dict] | None = None) -> dict:
    """operation의 openapi_extra를 만든다. 오류 응답과 추가 파라미터만 문서에 더한다(response=은 건드리지 "
    "않음)."""
    responses = {}
    for status, description in items:
        name = "ValidationErrorResponse" if status == 422 else "ErrorDetail"
        schema = {"$ref": f"#/components/schemas/{name}"}
        responses[status] = {
            "description": description,
            "content": {"application/json": {"schema": schema}},
        }
    extra: dict = {"responses": responses}
    if parameters:
        extra["parameters"] = parameters
    return extra


OWNER_HEADER = {
    "in": "header",
    "name": "X-Intro-Owner",
    "required": False,
    "description": "선택. 보낸 계정 ID가 현재 로그인 계정과 다르면 401 owner_mismatch.",
    "schema": {"type": "string"},
}


# --- Ninja 밖의 AI 엔드포인트(일반 Django 뷰) ---------------------------------
# 아래 모델은 검증에 쓰지 않고 문서 스키마만 만든다. 한도 숫자는 각 모듈의 상수를 가져다 쓴다.

TONE_DEFAULT = "담백하고 구체적으로, 과장 없이"
TONE_MAX = 60  # stream.py: [:60]으로 잘라 쓴다(거절하지 않음)
RECOMMEND_KINDS = list(rec.KIND_LABEL)  # 추천 항목 종류(recommend.py와 같은 목록)


class AiTranslateItem(BaseModel):
    key: str = Field(min_length=1, max_length=120, description="요청자가 정한 항목 키(요청 안에서 유일).")
    text: str = Field(
        min_length=1,
        max_length=MAX_ITEM_CHARS,
        description=f"번역할 한국어 본문. 공백만 있으면 안 되며 {MAX_ITEM_CHARS}자 이하.",
    )
    kind: str = Field(default="prose", description="prose(문장형) 또는 short(짧은 항목).")


class AiTranslateRequest(BaseModel):
    model_config = ConfigDict(title="AiTranslateRequest")
    target: str = Field(description='번역 대상 언어. "ja"(일본어) 또는 "en"(영어).')
    items: list[AiTranslateItem] = Field(
        min_length=1,
        max_length=TRANSLATE_MAX_ITEMS,
        description=f"번역할 항목. 1~{TRANSLATE_MAX_ITEMS}개, 전체 합계 {TRANSLATE_MAX_TOTAL}자 이하.",
    )
    name: str | None = Field(default=None, max_length=60, description="한국어 이름(가림 처리 후 복원에 씀).")
    name_target: str | None = Field(
        default=None,
        max_length=60,
        description=(
            "대상 언어로 쓴 이름(일본어 표기 또는 영문 이름). 번역문 안의 이름을 이 값으로 되돌립니다."
        ),
    )
    name_ja: str | None = Field(
        default=None, max_length=60, description="name_target의 옛 이름. name_target이 없을 때만 씁니다."
    )


class AiTranslateItemOut(BaseModel):
    key: str = Field(description="요청의 key.")
    text: str = Field(description="번역문(target 언어).")


class AiTranslateResponse(BaseModel):
    items: list[AiTranslateItemOut] = Field(description="번역된 항목(요청 순서).")
    missing: list[str] = Field(description="번역을 받지 못한 key 목록. 서버가 임의로 채우지 않습니다.")
    provider: str = Field(description="사용한 LLM 제공자 이름.")


class AiFeedbackLimit(BaseModel):
    max: int = Field(ge=1, le=FEEDBACK_MAX_LIMIT, description="분량 제한 값.")
    basis: str = Field(
        default="with_spaces", description="with_spaces, without_spaces, bytes, words 중 하나."
    )
    newline: str = Field(default="lf", description="lf 또는 crlf.")
    encoding: str = Field(default="utf8", description="utf8, cp949, shift_jis 중 하나.")


class AiFeedbackRequest(BaseModel):
    model_config = ConfigDict(title="AiFeedbackRequest")
    company: str = Field(max_length=FEEDBACK_MAX_LABEL, description="회사명(공백 제외 1~100자).")
    role: str = Field(default="", max_length=FEEDBACK_MAX_LABEL, description="직무(100자 이하, 선택).")
    question: str = Field(max_length=FEEDBACK_MAX_QUESTION, description="문항 내용(1~1000자).")
    answer: str = Field(
        max_length=FEEDBACK_MAX_ANSWER, description="검토할 답변(공백만 있으면 안 됨, 5000자 이하)."
    )
    limit: AiFeedbackLimit | None = Field(default=None, description="문항의 분량 제한. 없으면 null.")
    keywords: list[str] = Field(
        default_factory=list,
        max_length=FEEDBACK_MAX_KEYWORDS,
        description=(
            f"공고 키워드. {FEEDBACK_MAX_KEYWORDS}개까지, 하나에 {FEEDBACK_MAX_KEYWORD}자까지. "
            "중복은 한 번만 씁니다."
        ),
    )
    name: str | None = Field(
        default=None, max_length=FEEDBACK_MAX_NAME, description="지원자 이름(가림 처리용)."
    )
    lang: str = Field(default="ko", description="피드백 언어: ko 또는 en.")


class AiFeedbackImprovement(BaseModel):
    issue: str = Field(max_length=FEEDBACK_ITEM_CHARS, description="문제점.")
    suggestion: str = Field(max_length=SUGGESTION_CHARS, description="고치는 방법.")
    quote: str | None = Field(
        default=None,
        max_length=QUOTE_CHARS,
        description="답변 안의 인용 구절(답변에 실제로 있는 글만 남김). 없으면 null.",
    )


class AiFeedbackResponse(BaseModel):
    summary: str = Field(max_length=SUMMARY_CHARS, description="전체 평가 요약.")
    strengths: list[str] = Field(max_length=MAX_STRENGTHS, description="강점 목록(최대 3개).")
    improvements: list[AiFeedbackImprovement] = Field(
        max_length=MAX_IMPROVEMENTS, description="개선점 목록(최대 4개)."
    )
    provider: str = Field(description="사용한 LLM 제공자 이름.")


class AiRecommendPosting(BaseModel):
    company: str = Field(
        max_length=rec.COMPANY_CHARS, description=f"회사명(필수, {rec.COMPANY_CHARS}자 이하)."
    )
    role: str = Field(default="", max_length=rec.ROLE_CHARS, description=f"직무({rec.ROLE_CHARS}자 이하).")
    talent: list[str] = Field(
        default_factory=list,
        max_length=rec.TALENT_LINES,
        description=f"인재상 줄 목록(줄당 {rec.TALENT_CHARS}자 이하).",
    )
    required: list[str] = Field(
        default_factory=list,
        max_length=rec.SKILLS_MAX,
        description=f"필수 기술(항목당 {rec.SKILL_CHARS}자 이하).",
    )
    preferred: list[str] = Field(
        default_factory=list,
        max_length=rec.SKILLS_MAX,
        description=f"우대 기술(항목당 {rec.SKILL_CHARS}자 이하).",
    )
    questions: list[str] = Field(
        default_factory=list,
        max_length=rec.QUESTIONS_MAX,
        description=f"문항 목록(문항당 {rec.QUESTION_CHARS}자 이하).",
    )


class AiRecommendItem(BaseModel):
    id: str = Field(max_length=rec.ITEM_ID_CHARS, description="보관함 항목 ID. 응답에 그대로 돌려줍니다.")
    kind: str = Field(description=f"항목 종류: {', '.join(RECOMMEND_KINDS)}.")
    title: str = Field(max_length=rec.ITEM_TITLE_CHARS, description="항목 제목(필수).")
    text: str = Field(
        default="", max_length=rec.ITEM_TEXT_CHARS, description=f"항목 내용({rec.ITEM_TEXT_CHARS}자 이하)."
    )
    period: str = Field(
        default="",
        max_length=rec.ITEM_PERIOD_CHARS,
        description=f"기간 표기({rec.ITEM_PERIOD_CHARS}자 이하).",
    )
    tags: list[str] = Field(
        default_factory=list,
        max_length=rec.TAGS_MAX,
        description=f"태그(최대 {rec.TAGS_MAX}개, 각 {rec.TAG_CHARS}자 이하).",
    )


class AiRecommendRequest(BaseModel):
    model_config = ConfigDict(title="AiRecommendRequest")
    posting: AiRecommendPosting = Field(description="공고 정보.")
    items: list[AiRecommendItem] = Field(
        min_length=1,
        max_length=RECOMMEND_MAX_ITEMS,
        description=(
            f"고른 보관함 항목. 1~{RECOMMEND_MAX_ITEMS}개, 같은 ID는 한 번만. "
            f"전체 글자 합계는 {RECOMMEND_MAX_TOTAL}자 이하."
        ),
    )
    name: str | None = Field(default=None, max_length=rec.NAME_CHARS, description="지원자 이름(가림 처리용).")


class AiRecommendPerItem(BaseModel):
    id: str = Field(description="요청한 항목 ID.")
    relevance: str = Field(description="high, medium, low 중 하나.")
    how_to_use: str = Field(max_length=HOW_CHARS, description="공고에 어떻게 쓰면 좋은지.")
    target_question: int | None = Field(
        default=None,
        description="연결된 문항의 번호를 0부터 센 인덱스(posting.questions 배열 기준). 연결이 없으면 null.",
    )


class AiRecommendResponse(BaseModel):
    fit_summary: str = Field(max_length=FIT_CHARS, description="공고와 고른 항목이 맞는 정도 요약.")
    per_item: list[AiRecommendPerItem] = Field(description="항목별 추천(모델이 준 항목 중 유효한 것만).")
    gaps: list[str] = Field(
        max_length=MAX_GAPS, description=f"공고에 비해 부족한 점(최대 {MAX_GAPS}개, 각 {GAP_CHARS}자)."
    )
    suggested_order: list[str] = Field(description="추천 배치 순서(항목 ID 목록).")
    provider: str = Field(description="사용한 LLM 제공자 이름.")


class AiGenerateRequest(BaseModel):
    model_config = ConfigDict(title="AiGenerateRequest")
    experience_ids: list[str] = Field(
        default_factory=list,
        description=(
            f"근거로 쓸 경험 카드 ID(UUID). 앞에서 {MAX_EXPERIENCES}개만 씁니다. "
            f"비우면 내 카드 전부(앞 {MAX_EXPERIENCES}개)."
        ),
    )
    tone: str = Field(
        default=TONE_DEFAULT,
        description=f"글의 어조. {TONE_MAX}자를 넘으면 잘라서 씁니다(거절하지 않음).",
    )


class AiGenerateDelta(BaseModel):
    text: str = Field(description="생성 중인 글 조각.")


class AiGenerateDone(BaseModel):
    version_id: str = Field(description="저장된 답변 버전(AI 초안) ID.")
    text: str = Field(description="최종 초안 본문.")
    counts: Counts = Field(description="최종 본문의 글자수.")
    status: LimitStatus | None = Field(description="분량 제한 판정. 제한이 없으면 null.")
    cited_experience_ids: list[str] = Field(description="본문이 근거로 쓴 경험 카드 ID 목록.")


class AiGenerateError(BaseModel):
    detail: str = Field(description="실패 안내 문장. 이 이벤트 뒤에는 스트림이 끝납니다.")


GENERATE_DESCRIPTION = """답변 하나의 초안을 AI로 만들고, 결과를 Server-Sent Events(`text/event-stream`)로
흘려보냅니다.

- 결과는 답변 버전(AI 초안)으로 저장되며, 사용자가 '적용'하기 전까지 답변 본문에는 반영되지 않습니다.
- `experience_ids`를 보내면 그 경험 카드(최대 6개)를 씁니다.
보내지 않으면 내 경험 카드 가운데 문항에 맞는 것을 검색해 6개까지 고릅니다(키워드 BM25, 설정하면 의미 검색).
- 생성은 요청 연결과 분리된 백그라운드 작업으로 실행됩니다. 연결이 끊겨도 끝까지 진행되고, 끝나면 푸시 알림을
보냅니다.
- 다른 AI 기능과 같은 한도(등급 한도와 시간당 안전 한도)를 나눠 씁니다. 넘으면 429와 `code`.

| 이벤트 | data | 설명 |
| --- | --- | --- |
| `delta` | `{"text": "..."}` | 생성 중인 글 조각. 여러 번 옵니다. |
| `done` | `{"version_id", "text", "counts", "status", "cited_experience_ids"}` | 최종 결과. 분량 판정과 근거
카드 ID를 함께 줍니다. |
| `error` | `{"detail": "..."}` | 생성 실패. 이 뒤에 스트림이 끝납니다. |
"""


class AiDraftPosting(BaseModel):
    company: str = Field(default="", max_length=draft.COMPANY_CHARS, description="회사명.")
    role: str = Field(default="", max_length=draft.ROLE_CHARS, description="직무.")
    site: str | None = Field(
        default=None,
        description=(
            "채용 사이트 id(wanted·saramin·greenhouse 등, `GET /forms/sites`). "
            "보내면 그 사이트의 양식 기준을 프롬프트에 함께 넣습니다. 모르는 값은 무시합니다."
        ),
    )
    talent: list[str] = Field(
        default_factory=list,
        max_length=draft.LIST_ITEMS,
        description=f"공고의 인재상 문구(각 {draft.LIST_CHARS}자 이하). 경험 검색과 프롬프트에 씁니다.",
    )
    required: list[str] = Field(
        default_factory=list, max_length=draft.LIST_ITEMS, description="필수 기술(경험 검색에서 무게가 큼)."
    )
    preferred: list[str] = Field(default_factory=list, max_length=draft.LIST_ITEMS, description="우대 기술.")


class AiDraftQuestion(BaseModel):
    prompt: str = Field(min_length=1, max_length=draft.QUESTION_CHARS, description="문항(필수).")
    limit_max: int | None = Field(
        default=None, ge=1, le=draft.MAX_LIMIT, description="분량 제한. 없으면 null."
    )
    limit_basis: str = Field(default="with_spaces", description="with_spaces, without_spaces, bytes, words.")
    rule: dict = Field(
        default_factory=dict, description="글자 세는 규칙: unit(char·grapheme), newline(lf·crlf), encoding."
    )


class AiDraftItem(BaseModel):
    id: str = Field(max_length=120, description="요청자가 정한 경험 ID. done의 cited_item_ids로 돌아옵니다.")
    title: str = Field(default="", max_length=draft.TITLE_CHARS, description="경험 제목.")
    situation: str = Field(default="", max_length=draft.FIELD_CHARS, description="상황.")
    task: str = Field(default="", max_length=draft.FIELD_CHARS, description="과제.")
    action: str = Field(default="", max_length=draft.FIELD_CHARS, description="행동(담당 업무).")
    result: str = Field(default="", max_length=draft.FIELD_CHARS, description="결과(주요 성과).")
    tags: list[str] = Field(
        default_factory=list,
        max_length=draft.TAG_ITEMS,
        description=f"태그(각 {draft.TAG_CHARS}자 이하). 경험 검색에만 쓰고 AI에는 보내지 않습니다.",
    )


class AiDraftRequest(BaseModel):
    model_config = ConfigDict(title="AiDraftRequest")
    posting: AiDraftPosting = Field(default_factory=AiDraftPosting, description="공고 정보.")
    question: AiDraftQuestion
    items: list[AiDraftItem] = Field(
        min_length=1,
        max_length=draft.MAX_CANDIDATES,
        description=(
            f"경험 후보 1~{draft.MAX_CANDIDATES}개(내용이 하나는 있어야 함, id는 겹치지 않게). "
            f"서버가 문항에 맞는 {draft.MAX_ITEMS}개까지 골라 그것만 AI에 보냅니다."
        ),
    )
    avoid_item_ids: list[str] = Field(
        default_factory=list,
        max_length=draft.MAX_CANDIDATES,
        description="다른 문항에서 이미 쓴 경험 id. 점수를 낮춰 문항마다 다른 이야기를 쓰게 합니다.",
    )
    tone: str = Field(default=TONE_DEFAULT, max_length=draft.TONE_CHARS, description="글의 어조.")
    name: str | None = Field(
        default=None, max_length=draft.NAME_CHARS, description="지원자 이름(가림 처리용)."
    )


class AiDraftEvidence(BaseModel):
    id: str = Field(description="경험 ID(요청의 id).")
    reasons: list[str] = Field(description="경험 글에 들어 있던 공고·문항 낱말(최대 3개). 없으면 빈 목록.")


class AiDraftDone(BaseModel):
    text: str = Field(description="최종 초안 본문(저장하지 않음).")
    counts: Counts = Field(description="최종 본문의 글자수.")
    status: LimitStatus | None = Field(description="분량 제한 판정. 제한이 없으면 null.")
    cited_item_ids: list[str] = Field(description="본문이 근거로 쓴 경험 ID(요청의 id).")
    used_item_ids: list[str] = Field(description="검색으로 골라 AI에 보낸 경험 ID(맞는 순서).")
    evidence: list[AiDraftEvidence] = Field(description="고른 경험마다 고른 이유(공고·문항 낱말).")
    retrieval: str = Field(
        description="검색 방식: hybrid(키워드+의미), keyword, order(신호 없음, 받은 순서)."
    )
    provider: str = Field(
        description="요금제 단계 이름(basic·advanced·frontier). 모델 이름은 알리지 않습니다."
    )


DRAFT_DESCRIPTION = """작업실에서 경험으로 문항 하나의 초안을 쓰고, Server-Sent Events로 흘려보냅니다.

- 경험 후보를 30개까지 받아, 문항·인재상·필수/우대 기술에 맞는 경험을 6개까지 골라 그것만 AI에 보냅니다
(RAG: 키워드 BM25 + 설정하면 의미 검색, 순위 합치기). 사이트 양식 기준과 문항 유형 안내는 프롬프트 앞에
붙입니다(TAG·CAG).
- 서버에 공고·답변·경험 카드를 만들지 않고 요청에 담긴 글로만 씁니다.
- 결과도 저장하지 않습니다(적용은 화면에서 사용자가 고릅니다).
- 이름·연락처 같은 개인정보는 보내기 전에 가리고 결과에서 되돌립니다. 감사 기록에는 개수와 글자 수만 남깁니다.
- 연결이 끊기면 생성도 멈춥니다. 다른 AI 기능과 같은 한도를 나눠 쓰고, 넘으면 429와 `code`.

| 이벤트 | data |
| --- | --- |
| `delta` | `{"text": "..."}` |
| `done` | `AiDraftDone`: 본문·글자수·분량 판정·근거(cited_item_ids)·고른 경험(used_item_ids·evidence) |
| `error` | `{"detail": "..."}` |
"""


GENERATE_EXAMPLE = (
    'event: delta\ndata: {"text": "팀 프로젝트에서 물류 대시보드를 맡았습니다."}\n\n'
    'event: done\ndata: {"version_id": "0f8c...", "text": "...", "counts": {...}, "status": null, '
    '"cited_experience_ids": []}\n\n'
)

TRANSLATE_DESCRIPTION = (
    "이력서 항목을 한국어에서 일본어(target=ja) 또는 영어(target=en)로 번역합니다. "
    "이름과 연락처처럼 가려야 할 값은 번역 전에 자리표시자로 "
    "바꾸고, "
    "번역 후에 되돌립니다. 원문은 저장하지 않고, 감사 기록에는 개수와 글자 수만 남깁니다."
)
FEEDBACK_DESCRIPTION = (
    "답변 한 개에 대해 강점·개선점을 AI가 검토합니다. 답변과 피드백은 저장하지 않으며, 감사 기록에는 글자 "
    "수와 "
    "키워드 수만 남깁니다. 개선점의 인용(quote)은 답변에 실제로 있는 구절만 남깁니다."
)
RECOMMEND_DESCRIPTION = (
    "고른 보관함 항목을 공고에 맞춰 추천합니다(어떻게 쓸지, 연결할 문항, 부족한 점, 배치 순서). "
    "링크와 첨부는 받지 않으며, 서버는 아무것도 저장하지 않습니다. 감사 기록에는 항목 수·종류·글자 수만 "
    "남깁니다."
)


def _json_schema(model: type[BaseModel]) -> tuple[dict, dict]:
    """모델 스키마와 그 안의 $defs(components로 올릴 것)를 돌려준다."""
    schema = deepcopy(model.model_json_schema(ref_template="#/components/schemas/{model}"))
    defs = schema.pop("$defs", {})
    return schema, defs


def _body(model: type[BaseModel]) -> dict:
    return {
        "required": True,
        "content": {"application/json": {"schema": {"$ref": f"#/components/schemas/{model.__name__}"}}},
    }


def _ok(model: type[BaseModel]) -> dict:
    return {
        "description": "성공",
        "content": {"application/json": {"schema": {"$ref": f"#/components/schemas/{model.__name__}"}}},
    }


def _json_error(status: int, description: str) -> tuple[str, dict]:
    return str(status), {
        "description": description,
        "content": {"application/json": {"schema": {"$ref": "#/components/schemas/ErrorDetail"}}},
    }


def _csrf_html() -> tuple[str, dict]:
    return "403", {
        "description": "Django CSRF 검사 실패. 이 뷰는 Ninja가 아니라서 HTML 페이지로 답합니다.",
        "content": {"text/html": {"schema": {"type": "string"}}},
    }


def _ai_operation(
    *,
    operation_id: str,
    summary: str,
    description: str,
    request: type[BaseModel],
    response: type[BaseModel],
    errors: list[tuple[str, dict]],
) -> dict:
    responses = {"200": _ok(response)}
    responses.update(dict(errors))
    return {
        "operationId": operation_id,
        "summary": summary,
        "description": description,
        "tags": [TAG_AI],
        "security": [{"OwnerSessionAuth": []}],
        "requestBody": _body(request),
        "responses": responses,
    }


AI_ERRORS_COMMON = [
    _json_error(401, '로그인이 필요함. 본문 `{"detail": "로그인이 필요합니다."}`.'),
    _csrf_html(),
]


def extra_paths() -> tuple[dict, dict]:
    """Ninja 밖의 AI 엔드포인트 명세와 그 스키마를 돌려준다(경로 키는 부모 명세와 같은 /api/v1 형식)."""
    paths: dict = {}
    schemas: dict = {}

    def add(model: type[BaseModel]) -> None:
        schema, defs = _json_schema(model)
        schemas.setdefault(model.__name__, schema)
        for name, value in defs.items():
            schemas.setdefault(name, value)

    models = [
        AiTranslateRequest,
        AiTranslateResponse,
        AiFeedbackRequest,
        AiFeedbackResponse,
        AiRecommendRequest,
        AiRecommendResponse,
        AiGenerateRequest,
        AiGenerateDelta,
        AiGenerateDone,
        AiGenerateError,
        AiDraftRequest,
        AiDraftEvidence,
        AiDraftDone,
    ]
    for model in models:
        add(model)

    generate_responses = dict(
        [
            (
                "200",
                {
                    "description": "SSE 스트림(`text/event-stream`). 이벤트: delta → done 또는 error.",
                    "content": {
                        "text/event-stream": {
                            "schema": {"type": "string"},
                            "example": GENERATE_EXAMPLE,
                        }
                    },
                },
            ),
            _json_error(
                400,
                '요청 본문이 JSON이 아니거나 experience_ids가 UUID가 아님. 본문 `{"detail": "요청 형식이 '
                '올바르지 않습니다."}`.',
            ),
            _json_error(
                404,
                "답변을 찾을 수 없음(내 답변이 아니거나 없음). "
                '본문 `{"detail": "답변을 찾을 수 없습니다."}`.',
            ),
            _json_error(
                429,
                '시간당 AI 한도를 넘음. 본문 `{"detail": "생성 요청이 너무 많습니다. 잠시 후 다시 '
                '시도하세요."}`.',
            ),
            _csrf_html(),
            _json_error(401, '로그인이 필요함. 본문 `{"detail": "로그인이 필요합니다."}`.'),
            _json_error(405, "POST가 아닌 메서드."),
        ]
    )
    paths["/api/v1/answers/{answer_id}/generate"] = {
        "post": {
            "operationId": "generateAnswer",
            "summary": "답변 초안 생성(스트림)",
            "description": GENERATE_DESCRIPTION,
            "tags": [TAG_AI],
            "security": [{"OwnerSessionAuth": []}],
            "parameters": [
                {
                    "in": "path",
                    "name": "answer_id",
                    "required": True,
                    "description": "답변 ID(UUID).",
                    "schema": {"type": "string", "format": "uuid"},
                }
            ],
            "requestBody": _body(AiGenerateRequest),
            "responses": generate_responses,
        }
    }
    paths["/api/v1/ai/draft"] = {
        "post": {
            "operationId": "draftAnswer",
            "summary": "경험으로 답변 초안 쓰기(스트림, 저장 안 함)",
            "description": DRAFT_DESCRIPTION,
            "tags": [TAG_AI],
            "security": [{"OwnerSessionAuth": []}],
            "requestBody": _body(AiDraftRequest),
            "responses": dict(
                [
                    (
                        "200",
                        {
                            "description": "SSE 스트림(`text/event-stream`). delta → done 또는 error.",
                            "content": {"text/event-stream": {"schema": {"type": "string"}}},
                        },
                    ),
                    _json_error(400, '요청 형식·길이가 맞지 않음. 본문 `{"detail": "..."}`.'),
                    _json_error(429, 'AI 한도를 넘음. 본문 `{"detail", "code", "plan"}`.'),
                    _csrf_html(),
                    _json_error(401, '로그인이 필요함. 본문 `{"detail": "로그인이 필요합니다."}`.'),
                    _json_error(405, "POST가 아닌 메서드."),
                ]
            ),
        }
    }
    paths["/api/v1/ai/translate"] = {
        "post": _ai_operation(
            operation_id="translateResume",
            summary="이력서 번역(한국어 → 일본어·영어)",
            description=TRANSLATE_DESCRIPTION,
            request=AiTranslateRequest,
            response=AiTranslateResponse,
            errors=AI_ERRORS_COMMON
            + [
                _json_error(
                    400,
                    "지원하지 않는 target, 항목 수·글자 수 초과, key 중복 등. 본문에 이유가 한국어로 옵니다.",
                ),
                _json_error(429, "시간당 AI 한도를 넘음."),
                _json_error(
                    502,
                    '번역 중 오류. 본문 `{"detail": "번역 중 오류가 발생했습니다. 다시 시도해 주세요."}`.',
                ),
            ],
        )
    }
    paths["/api/v1/ai/feedback"] = {
        "post": _ai_operation(
            operation_id="reviewAnswer",
            summary="답변 피드백",
            description=FEEDBACK_DESCRIPTION,
            request=AiFeedbackRequest,
            response=AiFeedbackResponse,
            errors=AI_ERRORS_COMMON
            + [
                _json_error(400, "회사명·문항·답변 길이나 형식이 맞지 않음(detail에 이유)."),
                _json_error(429, "시간당 AI 한도를 넘음."),
                _json_error(
                    502,
                    '피드백을 만들지 못함. 본문 `{"detail": "피드백을 만들지 못했습니다. 다시 시도해 '
                    '주세요."}`.',
                ),
            ],
        )
    }
    paths["/api/v1/ai/recommend"] = {
        "post": _ai_operation(
            operation_id="recommendItems",
            summary="보관함 항목 추천",
            description=RECOMMEND_DESCRIPTION,
            request=AiRecommendRequest,
            response=AiRecommendResponse,
            errors=AI_ERRORS_COMMON
            + [
                _json_error(
                    400, "입력 형식 오류(항목 수, 중복 ID, 허용되지 않은 kind, 전체 글자 수 초과 등)."
                ),
                _json_error(429, "시간당 AI 한도를 넘음."),
                _json_error(
                    502,
                    '추천을 만들지 못함. 본문 `{"detail": "추천을 만들지 못했어요. 다시 시도해 주세요."}`.',
                ),
            ],
        )
    }
    return paths, schemas
