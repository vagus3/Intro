# intro: 자소서 멀티 플랫폼

경험을 한 곳에 정리해 두면, 채용 공고마다 문항과 **사이트별 글자수 규칙**에 맞춰 AI가 초안을 만들어 주는 서비스입니다. 초안은 사용자의 경험에서만 근거를 가져오고, 적용 여부는 사용자가 고릅니다. 개인정보는 회원별 키로 암호화해 저장합니다.

![작성 화면](docs/design/screenshots/03-workspace-q1.png)

## 다섯 가지 질문에 대한 답

| 질문 | 결론 | 문서 |
|---|---|---|
| 1. 개인정보 보안은 어떻게? | 회원별 키 **봉투 암호화**(KMS) + 탈퇴 시 키 파기, PostgreSQL **RLS**로 남의 데이터 조회 차단, **비밀번호 없는 로그인**(패스키·소셜·이메일 코드), AI에는 **연락처·이름을 가린 채** 전송, 추가 전용 **감사 로그**. 다른 채용 사이트 비밀번호는 저장하지 않음 | [01-security.md](docs/01-security.md) |
| 2. 웹 UI 시안 | "원고지" 콘셉트: 글자수 제한을 원고지 칸으로 보여 주는 작성 화면, 경험 보관함, 공고 가져오기, 보안 센터 등 7개 화면을 실제 Next.js로 구현 | [02-ui-design.md](docs/02-ui-design.md) |
| 3. PWA vs 네이티브(Kotlin·Swift) | **웹 → PWA**로 시작. 지원서 칸 채우기는 **브라우저 확장**. 네이티브는 조건이 생기면 Kotlin·Swift 두 벌이 아니라 **Expo(React Native)** 한 벌로 | [03-platform-strategy.md](docs/03-platform-strategy.md) |
| 4. 아키텍처 | Next.js(BFF) → Django API(모듈형 모놀리스, ASGI) → PostgreSQL(RLS) + KMS, AI는 SSE 스트리밍, Rust 텍스트 엔진은 라이브러리로 내장 | [04-architecture.md](docs/04-architecture.md) |
| 5. Next.js + Python(Django) + Rust | **Django + Django Ninja** 추천. Rust는 서비스 전체가 아니라 **"글자수·PII 규칙 엔진" 한 크레이트**로 만들어 서버(PyO3)와 브라우저(WASM)가 같은 코드를 쓰게 함 | [05-tech-stack.md](docs/05-tech-stack.md) |

주요 결정의 배경은 [설계 결정 기록(ADR)](docs/adr/README.md)에 있습니다.

## 저장소 구조

```
intro/
├── apps/
│   ├── web/            Next.js 16 (App Router, Tailwind v4) — UI 시안, PWA 매니페스트, BFF 재작성
│   └── api/            Django 6.1 + Ninja — 인증(allauth headless), 봉인 필드, RLS, 감사 로그, AI 스트림
├── crates/
│   ├── textrules-core/ Rust: 사이트 규칙별 글자수·바이트, 정규화, PII 마스킹
│   ├── textrules-py/   PyO3 바인딩 → Python 모듈 intro_textrules
│   └── textrules-wasm/ wasm-bindgen 바인딩(브라우저·크롬 확장용)
├── fixtures/           Rust·Python·TS 구현이 모두 통과해야 하는 공용 테스트 벡터
├── infra/              로컬 PostgreSQL(앱 전용 일반 역할)·Redis
├── .github/            CI(Rust·API·Web 검사)와 Dependabot 설정
└── docs/               설계 문서, ADR, 화면 캡처
```

## 실행하기

필요한 것: Node.js 20.9 이상(`npm test`는 22.18 이상), [uv](https://docs.astral.sh/uv/), (선택) Docker, (선택) Rust(`rustup`)

### 1) 웹 시안만 보기

```bash
cd apps/web
npm install
npm run dev            # http://localhost:3000
```

목데이터로 모든 화면이 동작합니다. `/applications/hanbit-frontend`가 작성 화면입니다.

### 2) 백엔드까지

```bash
docker compose -f infra/docker-compose.yml up -d     # PostgreSQL + Redis (선택)

cd apps/api
cp .env.example .env
uv run --env-file .env python manage.py genkek       # 출력된 INTRO_LOCAL_KEK=... 를 .env에 붙여 넣기
uv sync --group dev                                  # Rust 엔진까지: uv sync --group dev --extra rust
uv run --env-file .env python manage.py migrate
uv run --env-file .env python manage.py runserver    # http://localhost:8000/api/v1/docs
```

API 문서(명세, 노출 정책, 명세 재생성)는 [`docs/api/README.md`](docs/api/README.md)를 보세요.

Docker 없이 SQLite로 돌리려면 `.env`에서 `POSTGRES_`로 시작하는 다섯 줄을 지우세요(RLS 검증은 PostgreSQL에서만 됩니다).

웹(`apps/web`)은 `/api/v1`, `/_allauth` 요청을 `API_ORIGIN`(기본 `http://localhost:8000`)으로 넘깁니다. 운영 서버는 ASGI(Granian)로 띄웁니다: `uv sync --extra server` 후 `granian --interface asginl config.asgi:application`.

### 3) 테스트

```bash
cargo test -p textrules-core                          # Rust (공용 벡터 포함)
cd apps/api && uv run pytest                          # Django (PostgreSQL 환경변수를 주면 RLS 테스트까지)
cd apps/web && npm test && npm run lint && npm run build
```

> CI(Rust·API·Web 검사)는 `.github/workflows/ci.yml`에서 push와 PR마다 실행됩니다.

### 4) Docker로 전체 실행 · 버전 배포

```bash
cp infra/.env.example infra/.env        # INTRO_LOCAL_KEK 채우기: (cd apps/api && uv run python manage.py genkek)
docker compose -f infra/docker-compose.yml --profile app up -d --build
# → http://localhost:3000  (migrate가 먼저 한 번 돌고, api가 healthy가 되면 web이 뜸)
```

- 이미지: `apps/api/Dockerfile`(Rust 엔진 wheel + Django/Granian, `/healthz` 헬스체크), `apps/web/Dockerfile`(Next.js standalone).
- 웹의 API 주소(`API_ORIGIN`)는 **빌드할 때** 정해집니다. 기본값은 compose 서비스 이름 `http://api:8000`이고, 다른 환경은 `--build-arg API_ORIGIN=...`로 빌드하세요.
- compose의 `--profile app`은 운영 이미지(DEBUG 꺼짐)를 HTTP로 띄웁니다. 보안 쿠키가 붙으므로 Chrome·Firefox의 `localhost`에서는 동작하지만, 패스키는 HTTPS나 `DJANGO_DEBUG=1`에서 확인하세요.
- `.github/workflows/docker.yml`
  - PR: 두 이미지가 빌드되는지만 확인
  - `main` push: `ghcr.io/vagus3/intro-api:edge`, `intro-web:edge`
  - 버전 태그: `apps/web/package.json`과 `apps/api/pyproject.toml`의 version을 올리고 커밋한 뒤 `git tag v0.2.0 && git push --tags` → `0.2.0`·`0.2`·`latest` (amd64 + arm64). 태그와 두 파일의 버전이 다르면 실패합니다.
- 올라간 이미지로 띄우기: `infra/.env`에 `INTRO_API_IMAGE`, `INTRO_WEB_IMAGE`를 지정하고 `up -d`(빌드 생략). 이전 버전으로 되돌릴 때도 태그만 바꾸면 됩니다.

## 이번 작업에서 확인한 것

| 항목 | 결과 |
|---|---|
| Rust 코어 | 테스트 17개 통과, `clippy -D warnings`·`fmt` 통과, PyO3 abi3 wheel 빌드 |
| 세 구현의 동일성 | Rust·Python·TS가 공용 벡터 통과, Python 폴백과 Rust는 무작위 입력 300개 × 규칙 36가지에서 일치 |
| Django | SQLite 109개, PostgreSQL 113개 통과(RLS 격리, 감사 로그 DB 차단, PII 마스킹, 로그 가림, 재인증 포함) |
| 실제 서버 | Granian(ASGI) + PostgreSQL + Rust 확장으로 SSE 스트림, 자리표시 복원, CSRF 차단 확인 |
| 웹 | `next build`·ESLint 통과, 데스크톱·모바일 화면 캡처에서 콘솔 에러 없음 |
| 확인 못 한 것 | WASM 실제 빌드(`wasm32` 대상 툴체인을 작업 환경에서 받을 수 없었음, `npm run build:wasm`으로 로컬 확인 필요), Docker 이미지 빌드 |

## 다음 할 일

1. 로그인·가입·탈퇴 화면과 이력서의 계정(서버) 저장은 완료(`apps/web/README.md`, ADR-0007). 남은 일: API 운영 배포와 메일 발송 설정
2. 경험·답변 자동 저장, 버전 비교
3. Web Push 마감 알림(서비스 워커)
4. 크롬 확장(MV3)의 사이트별 입력 컨트롤 지원 확대와 글자수 규칙 검증. 일본 사이트(마이나비·KOREC 등)는 실제 지원서 양식에서 칸 인식 확인 필요
5. 일본어 변환: 실제 AI 제공자(`INTRO_LLM_PROVIDER=openai_compatible`)를 연결해 번역 품질 점검, 출시 전 처리방침에 제공자·처리 국가 명시
5. 공개 출시 전: KMS 전환, 키 저장소 분리, nonce CSP, 개인정보 처리방침·AI 이용 안내(01-security.md 5장)
