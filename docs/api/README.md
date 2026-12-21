# API 문서 (Swagger)

`/api/v1` 아래 HTTP API의 명세와 사용 방법입니다. 명세는 Django Ninja가 코드에서 만들고, 저장소에는 그 사본(`docs/api/openapi.json`)을 둡니다.

## 보는 법

- 로컬 서버를 띄운 뒤 Swagger UI: `http://127.0.0.1:8000/api/v1/docs`
- 명세 JSON: `http://127.0.0.1:8000/api/v1/openapi.json`
- 저장소의 사본: `docs/api/openapi.json` (OpenAPI 3.1, 작업 55개, 태그 10개)

화면은 태그별로 묶여 있습니다. 순서는 계정, 이력서, 경험 보관함, 경험 카드, 지원서·답변, AI, 푸시 알림, 고객센터입니다.

## 에이전트용 API

AI 에이전트가 Bearer 토큰으로 쓰는 API(읽기, 사용자가 허락한 토큰은 이력서·보관함 쓰기)는 `/api/agent/v1`이고, 명세는 `/api/agent/v1/openapi.json`(사본 `docs/api/agent-openapi.json`)입니다. 이 명세는 `INTRO_API_DOCS`와 상관없이 공개됩니다. 설계: `docs/design/agent-access.md`.

MCP 클라이언트가 토큰 없이 연결하는 OAuth 흐름은 이 명세에 없는 표준 엔드포인트입니다: `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, `POST /api/agent/oauth/register`(동적 등록), 웹 `/oauth/authorize`(동의 화면), `POST /api/agent/oauth/token`(인가 코드·갱신), `POST /api/agent/oauth/revoke`. 동의 화면이 쓰는 `GET /api/v1/oauth/client`, `POST /api/v1/oauth/authorize`는 `/api/v1` 명세에 있습니다.

## Try it out (직접 호출)

- 로그인이 필요합니다. 로그인 전에 Try it out을 쓰면 401이 옵니다. 로그인은 웹 화면이나 allauth headless API(`/_allauth/browser/v1/auth/login`)로 하고, 같은 브라우저에서 Swagger를 열면 세션 쿠키(`sessionid`)가 함께 갑니다.
- 상태를 바꾸는 요청(POST·PUT·PATCH·DELETE)에는 `X-CSRFToken` 헤더가 필요합니다. Swagger 페이지가 `csrftoken` 쿠키 값을 자동으로 붙입니다(페이지에 `data-api-csrf="true"`가 들어 있음).
- 데이터 내보내기와 탈퇴는 최근 5분 안에 재인증해야 합니다. 아니면 401 `reauthentication_required`가 옵니다.
- `/api/v1/answers/{answer_id}/generate`는 `text/event-stream`(SSE) 응답입니다. Swagger는 이벤트를 나눠 보여 주지 않으니, 초안 생성은 웹 화면에서 확인하세요.

## 노출 정책 (`INTRO_API_DOCS`)

| 값 | 동작 | 기본값 |
| --- | --- | --- |
| `public` | Swagger UI와 `openapi.json`을 누구나 봄 | `DJANGO_DEBUG`가 켜져 있을 때 |
| `staff` | 관리자(staff) 계정만 봄. 그 밖에는 관리자 로그인 화면으로 보냄 | `DJANGO_DEBUG`가 꺼져 있을 때(운영) |
| `off` | 두 경로를 모두 만들지 않음 | - |

그 밖의 값이면 설정 오류로 서버가 시작되지 않습니다.

allauth 명세(`/_allauth/openapi.json`)는 `public`이고 PyYAML이 설치된 경우에만 켜집니다. PyYAML은 `django-allauth[headless-spec]` 추가 의존성이라, 지금 개발 환경에는 없어서 꺼져 있습니다.

## 명세 다시 만들기

작업을 추가하거나 바꾸면 사본을 다시 만들어야 합니다. 사본이 명세와 다르면 테스트(`tests/test_openapi.py`)가 실패합니다.

```bash
cd apps/api
uv run --env-file .env python manage.py export_openapi_schema --api intro.api.api \
  --output ../../docs/api/openapi.json --indent 2 --sorted
```

## 태그와 작업 수

| 태그 | 작업 수 | 대상 |
| --- | --- | --- |
| 계정 | 4 | `/me`, `/me/consents`, `/me/export` |
| 이력서 | 2 | `/vault/resume/{kind}` (source, ja) |
| 경험 보관함 | 4 | `/vault/bank/items`, `/vault/bank/variants` |
| 경험 카드 | 5 | `/vault/experiences*` |
| 지원서·답변 | 6 | `/textrules/count`, `/postings*`, `/answers/{id}`, `/answers/{id}/versions` |
| AI | 4 | `/answers/{id}/generate`, `/ai/translate`, `/ai/feedback`, `/ai/recommend` |
| 푸시 알림 | 3 | `/push/config`, `/push/subscriptions`, `/push/unsubscribe` |
| 고객센터 | 4 | `/support/inquiries`, `/support/inquiries/{inquiry_id}` |

AI 4개는 Ninja가 아닌 일반 Django 뷰라서 코드를 읽어 `intro/openapi.py`에 따로 적어 둡니다. 뷰를 바꾸면 이 파일도 같이 바꿔야 합니다.
