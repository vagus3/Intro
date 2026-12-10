# G. API 문서(Swagger) 정리 — 브랜치 `feature/api-swagger`

사용자 요청(원문): "지금 프로젝트 내에 만들어진 API를 swagger에 정리를 좀 해줄래"

목표: 이 프로젝트의 **모든** HTTP API를 Swagger UI(OpenAPI 3)에서 한눈에 보고, 요청·응답 형식, 인증, 오류, 한도를 알 수 있게 한다. **런타임 동작은 바꾸지 않는다(문서만).** 뷰 함수의 로직, `response=` 선언, URL은 그대로 둔다.

## 0. 작업 위치와 명령 (중요)

- 작업 위치: `/home/claude/intro-swagger` — `main`(aa8dd67)에서 만든 **git worktree**, 브랜치 `feature/api-swagger`가 이미 체크아웃돼 있다.
- `/home/claude/intro`(메인 체크아웃)는 다른 작업이 쓰므로 **절대 건드리지 말 것**(파일 수정·브랜치 전환·커밋 금지). 읽기만 가능.
- 이 worktree에는 가상환경이 없다. 메인 가상환경의 파이썬을 그대로 쓴다(프로젝트는 `package = false`라 코드가 venv에 설치돼 있지 않고, 현재 디렉터리의 코드가 쓰인다):
```
cd /home/claude/intro-swagger/apps/api
PY=/home/claude/intro/apps/api/.venv/bin/python
$PY -m ruff check . && $PY -m ruff format --check .
$PY -m pytest -q
DJANGO_SETTINGS_MODULE=config.settings_test $PY manage.py makemigrations --check --dry-run
```
- `uv sync`, `uv run`은 쓰지 말 것(메인 venv를 바꿀 수 있음).
- 서버를 띄워 확인할 때: `DJANGO_SETTINGS_MODULE=config.settings_test $PY manage.py runserver 127.0.0.1:8031 --noreload` (백그라운드로 띄우고 확인 후 반드시 종료). 웹(apps/web)은 이 작업에서 손대지 않는다.
- 공통 규칙은 `/home/claude/designs/haiku-common.md`를 따른다. 단 경로·명령은 이 문서 0절이 우선한다. **push·PR 금지.**
- 이 설계 문서를 첫 커밋에 `docs/design/api-swagger.md`로 복사해 함께 커밋한다.

## 1. 현재 상태 (확인된 사실)

- Django Ninja 1.8 `intro/api.py`의 `api`(NinjaAPI, `config/urls.py`에서 `api/v1/` 아래). 라우터 5개, 작업 24개:
  - `intro/accounts/api.py`: GET `/me`, PATCH `/me/consents`, POST `/me/export`, DELETE `/me`
  - `intro/vault/api.py`: GET·POST `/vault/experiences`, GET·PATCH·DELETE `/vault/experiences/{exp_id}`, GET·PUT `/vault/resume/{kind}`
  - `intro/vault/bank_api.py`: GET·PUT `/vault/bank/items`, GET·PUT `/vault/bank/variants`
  - `intro/applications/api.py`: POST `/textrules/count`, GET·POST `/postings`, GET `/postings/{posting_id}`, PUT `/answers/{answer_id}`, GET `/answers/{answer_id}/versions`
  - `intro/notify/api.py`: GET `/push/config`, POST `/push/subscriptions`, POST `/push/unsubscribe`
- 기본 Swagger UI `/api/v1/docs`, 명세 `/api/v1/openapi.json`. 접근 제한 없음. 요약·설명·태그·operationId는 자동값이거나 비어 있음.
- **Ninja 밖**의 일반 Django 뷰 4개(`config/urls.py`) — 명세에 빠져 있음:
  - POST `/api/v1/answers/{answer_id}/generate` — SSE 스트림, `intro/applications/stream.py`의 `generate_answer_stream`
  - POST `/api/v1/ai/translate` — `intro/ai/views.py`의 `translate_resume`
  - POST `/api/v1/ai/feedback` — `answer_feedback`
  - POST `/api/v1/ai/recommend` — `recommend_items`
- 인증·가입은 allauth headless(`/_allauth/browser/v1/...`). allauth 자체 명세는 `HEADLESS_SERVE_SPECIFICATION`(기본 False)로 켤 수 있다.
- 인증 방식: `OwnerSessionAuth`(Ninja `SessionAuth` 하위) — 세션 쿠키 + CSRF. 웹은 Next.js BFF가 같은 출처로 `/api/v1`, `/_allauth`를 프록시한다(`docs/04-architecture.md` 참고).

## 2. 할 일

### 2.1 태그와 API 상위 설명

태그 7개, 이 순서로(이름 한국어, 설명 한 줄씩 — 코드를 읽고 정확하게):

| 태그 | 대상 |
| --- | --- |
| 계정 | accounts 4개 |
| 이력서 | `/vault/resume/{kind}` 2개 |
| 경험 보관함 | `/vault/bank/*` 4개 |
| 경험 카드 | `/vault/experiences*` 5개 (초안 생성에 쓰이는 STAR 경험 카드 — 코드에서 용도 확인해 설명) |
| 지원서·답변 | `/postings*`, `/answers/{id}`, `/answers/{id}/versions`, `/textrules/count` |
| AI | Ninja 밖 4개 (generate 포함) |
| 푸시 알림 | `/push/*` 3개 |

- 태그 순서·설명은 NinjaAPI의 `openapi_extra`(루트 `tags`) 또는 2.3의 `get_openapi_schema` 재정의에서 넣는다(설치된 Ninja 코드에서 루트 `openapi_extra` 병합 방식 확인).
- `NinjaAPI(description=...)`을 한국어 마크다운으로 채운다. 반드시 코드와 맞게:
  1. 인증: 세션 쿠키(`sessionid` — 실제 쿠키 이름은 settings 확인), 상태를 바꾸는 요청은 `X-CSRFToken` 헤더 = `csrftoken` 쿠키 값(실제 이름 확인). 로그인·가입·로그아웃은 allauth headless 명세 링크(2.4에서 확인한 경로).
  2. 공통 오류 형식(코드에서 실제로 쓰는 모양: Ninja `HttpError`의 `{"detail": ...}`, 직접 만든 오류 코드 등).
  3. 동시 편집: 이력서·보관함 문서의 `version` 규칙과 409 `version_conflict`, `X-Intro-Owner` 헤더 불일치 시 401(코드 확인).
  4. AI 한도: 사용자별 시간당 `INTRO_AI_RATE_LIMIT_PER_HOUR`(기본 120, 처음엔 30)를 4개 AI 기능이 나눠 씀. 등급 한도는 docs/design/billing.md, 초과 시 응답 코드(코드 확인).
  5. 개인정보: 민감 필드는 서버에서 봉인 저장, AI로 보내기 전 가림 — 한두 문장, `docs/01-security.md` 링크.

### 2.2 작업별 문서 (24개)

모든 Ninja 작업에:
- `summary`: 한국어 짧은 제목(예: "내 계정 정보", "이력서 저장").
- `description`: 1~3문장 — 무엇을 하는지, 주요 제약·한도, 저장 여부, 주의점. 코드에 근거한 사실만.
- `operation_id`: 영어 camelCase, 고유. 정해진 이름을 쓴다:
  getMe, updateConsents, exportMyData, deleteMe, countText, listPostings, createPosting, getPosting, saveAnswer, listAnswerVersions, listExperiences, createExperience, getExperience, updateExperience, deleteExperience, getResume, saveResume, getBankItems, saveBankItems, getBankVariants, saveBankVariants, getPushConfig, subscribePush, unsubscribePush
- `tags`: 2.1 표대로(라우터 `Router(tags=[...])`로 줘도 됨 — 단 applications 라우터의 `/textrules/count`도 "지원서·답변").
- 오류 응답은 **문서에만** 추가: `openapi_extra={"responses": {...}}`. `response=` 선언은 바꾸지 말 것(바꾸면 런타임 검증·직렬화가 달라진다). 각 작업이 실제로 돌려줄 수 있는 코드만(401 미인증, 403 CSRF, 404, 409, 422 검증 오류, 429 등 — 코드와 Ninja 동작으로 확인). 본문 스키마는 components의 공용 스키마를 `$ref`로.
- 요청 헤더 파라미터(`X-Intro-Owner` 등)를 읽는 작업은 `openapi_extra`의 `parameters`로 문서화.
- 경로 파라미터 `kind` 같은 열거값은 허용 값(예: source, ja — 코드 확인)을 설명에.
- 필드 설명: Schema 클래스에 이미 있는 필드는 가능한 범위에서 `Field(description=...)`을 추가해도 되지만, 타입·기본값·검증은 바꾸지 말 것. 범위가 너무 크면 핵심 Schema(MeOut, ResumeDocOut, BankDocOut, PostingDetail, AnswerOut)만.

### 2.3 Ninja 밖 4개 엔드포인트를 명세에 합치기

- 새 파일 `intro/openapi.py`:
  - 문서 전용 Pydantic 모델: 각 뷰가 **실제로** 읽는 요청 필드·타입·한도와 응답 모양을 그대로 옮긴다(`intro/ai/views.py`의 `parse`, `read_feedback_request`, `_text`, recommend 파서, `intro/ai/feedback.py`·`recommend.py`·`translate.py`의 출력 정리 코드, `intro/applications/stream.py`). 한도 숫자는 코드의 상수를 import 해서 쓰는 것이 가장 좋다(문서와 코드가 어긋나지 않게). 상수가 없으면 숫자를 적고 근거 위치를 주석으로.
  - `extra_paths()` → `(paths: dict, schemas: dict)`를 돌려주는 함수. 모델 스키마는 `model_json_schema(ref_template="#/components/schemas/{model}")`로 만들고 `$defs`는 components로 올린다.
  - generate: 응답 `text/event-stream`. 이벤트 이름과 `data` JSON 모양을 stream.py에서 읽어 description에 표로, 예시 1개.
  - 각 경로에 `tags: ["AI"]`, `summary`, `description`, `operationId`(generateAnswer, translateResume, reviewAnswer, recommendItems), `security`(세션), 실제 오류 코드(400/401/403/404/429/502 등 — 코드 확인).
- `intro/api.py`: `NinjaAPI` 하위 클래스(예: `IntroAPI`)에서 `get_openapi_schema`를 재정의해 부모 결과에 `extra_paths()`를 합친다. 경로 키 형식은 부모 명세의 키와 같게(예: `/api/v1/ai/feedback`; path_prefix 처리 확인). 기존 `api` 객체 이름·URL·auth는 그대로.
- 뷰 코드는 바꾸지 않는다.

### 2.4 문서 노출 정책

- 설정 `INTRO_API_DOCS` (env, 값 `public` | `staff` | `off`). 기본: `DEBUG`면 `public`, 아니면 `staff`. 잘못된 값이면 `ImproperlyConfigured`.
- `public`: 지금처럼 공개. `staff`: `docs_decorator=staff_member_required`(Swagger UI와 openapi.json 모두 — Ninja가 둘 다 감싸는지 확인). `off`: `docs_url=None`, `openapi_url=None`.
- 구성 로직은 테스트할 수 있게 작은 함수로 분리(예: `docs_options(mode) -> dict`)해 `NinjaAPI(**docs_options(...))`로 쓴다.
- allauth 명세: `HEADLESS_SERVE_SPECIFICATION = (INTRO_API_DOCS == "public")`. 설치된 allauth에서 명세가 열리는 URL(예: `/_allauth/openapi.html` 등 — `allauth/headless` 코드에서 확인)을 API 설명의 링크로.
- `docs/01-security.md`: 운영 체크리스트/설정 부분에 한 줄 — "API 문서(Swagger)는 운영에서 staff 전용이 기본(`INTRO_API_DOCS`)".

### 2.5 정적 명세 파일, 안내 문서, 테스트

- `docs/api/openapi.json`: Ninja의 `export_openapi_schema` 명령으로 생성(설치된 명령의 옵션 확인 — `--api intro.api.api`, `--output`, 들여쓰기 2, 정렬 옵션이 있으면 사용). 생성 명령은 README에.
- `docs/api/README.md`(한국어, 짧게):
  - 보는 법: 로컬에서 `runserver` 후 `http://127.0.0.1:8000/api/v1/docs`, 명세 `/api/v1/openapi.json`, 파일 `docs/api/openapi.json`.
  - Try it out: 같은 출처(8000)에서 allauth로 로그인해야 세션 쿠키가 생긴다는 점, CSRF 헤더를 Ninja Swagger가 자동으로 붙이는지(설치된 `ninja/templates/ninja/swagger*.html`·`static/ninja/swagger-ui-init.js` 확인) 정확히.
  - 노출 정책(`INTRO_API_DOCS`), 명세 재생성 명령, 태그 목록과 엔드포인트 수.
- `README.md`(저장소 루트) 또는 `docs/04-architecture.md`에 `docs/api/README.md` 링크 한 줄.
- `tests/test_openapi.py`:
  1. 모든 Ninja 작업(명세 paths 전부)에 `summary`, `tags`, `operationId`가 있고 operationId가 모두 다르다.
  2. 위 2.2의 operationId 24개와 2.3의 4개가 모두 있다(총 28).
  3. 4개 추가 경로가 있고 `$ref`가 모두 components에서 풀린다(명세 전체의 `$ref` 문자열을 모아 대상 존재 확인).
  4. `docs/api/openapi.json`이 지금 생성한 명세와 같다. 다르면 실패 메시지에 재생성 명령을 적는다.
  5. `docs_options`: public/staff/off 각각 기대한 인자를 돌려준다. 가능하면 staff 데코레이터가 익명 요청을 로그인으로 보내는지(302)도.
- 기존 테스트가 전부 그대로 통과해야 한다.

## 3. 커밋 계획

1. `Document API operations for Swagger` — 설계 문서 복사(docs/design/api-swagger.md), 태그·상위 설명·작업별 summary/description/operation_id/오류 문서.
2. `Add the AI endpoints outside Ninja to the OpenAPI schema` — `intro/openapi.py`, `get_openapi_schema` 재정의, 관련 테스트.
3. `Gate API docs and export the schema` — `INTRO_API_DOCS`, allauth 명세, `docs/api/*`, 보안 문서 한 줄, 나머지 테스트.

## 4. 완료 기준

- `/api/v1/openapi.json`에 28개 작업, 7개 태그(순서대로), 모든 작업에 한국어 summary·description과 영어 operationId.
- `/api/v1/docs`가 public 모드에서 200, Swagger UI에 태그별로 묶여 보인다(runserver로 띄워 curl로 docs HTML과 openapi.json 확인).
- 뷰·URL·응답 동작 변화 없음(기존 테스트 전부 통과).
- `docs/api/openapi.json`이 커밋돼 있고 drift 테스트가 통과.
- ruff check·format, pytest, makemigrations --check 모두 통과.

## 5. 위험·주의

- `response=`를 바꾸지 말 것(오류 코드 추가도 문서용 `openapi_extra`로만).
- 문서에 코드와 다른 한도·필드를 적지 말 것 — 상수 import 우선.
- 명세에 실제 비밀값·개인정보 예시를 넣지 말 것(예시는 가짜 값: "홍길동", "user@example.com" 등).
- NinjaAPI는 import 시점에 구성된다. 설정에 따라 다른 docs 옵션을 테스트하려면 `docs_options` 함수를 직접 테스트한다.
- 보고서에 Swagger UI 화면을 확인한 방법과 결과(엔드포인트 수, 태그 순서)를 적는다.
