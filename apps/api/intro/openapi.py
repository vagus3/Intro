"""OpenAPI 문서 공통 조각: 태그, API 설명, 공용 오류 스키마, 작업별 오류 응답 도우미.

이 모듈은 문서만 만든다. 뷰 로직, URL, response= 선언은 여기서 바꾸지 않는다.
"""

from __future__ import annotations

TAG_ACCOUNT = "계정"
TAG_RESUME = "이력서"
TAG_BANK = "경험 보관함"
TAG_EXPERIENCE = "경험 카드"
TAG_APPLICATION = "지원서·답변"
TAG_AI = "AI"
TAG_PUSH = "푸시 알림"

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
- 초안 생성, 이력서 번역, 답변 피드백, 보관함 추천은 계정마다 시간당 `INTRO_AI_RATE_LIMIT_PER_HOUR`(기본
30회)를 함께 씁니다. 넘으면 429입니다.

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
