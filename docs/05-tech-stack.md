# 05. 기술 스택과 Rust 활용 검토

## 1. 결론

| 영역 | 선택 | 확인한 버전(2026-11) | 한 줄 이유 |
|---|---|---|---|
| 웹 | **Next.js** App Router, Turbopack, Cache Components | 16.4.6 | 이미 익숙한 스택, SSR·BFF·PWA를 한 프레임워크로 |
| UI | React, Tailwind CSS v4, lucide-react | 19.3 / 4.3 | 디자인 토큰을 CSS `@theme`로 관리 |
| 백엔드 | **Django + Django Ninja** (모듈형 모놀리스) | 6.1.3 / 1.8.0 | 인증·관리자·ORM·마이그레이션·보안 기본기 + FastAPI식 타입 스키마 |
| 인증 | django-allauth (headless, mfa, socialaccount) | 65.23 | 패스키·카카오/네이버/Google·이메일 코드·재인증 |
| DB | PostgreSQL + psycopg | 16+ / 3.3 | 행 수준 보안(RLS), 신뢰성 |
| 암호화 | `cryptography`(AES-256-GCM) + KMS | 46+ | 검증된 구현, 직접 암호를 만들지 않음 |
| ASGI 서버 | Granian | 2.8 | AI 스트림(SSE)을 위한 ASGI. Rust로 작성된 Python 앱 서버 |
| **Rust** | 텍스트 규칙 엔진 1개 크레이트 → PyO3(서버) + WASM(브라우저) | Rust 1.85+, PyO3 0.30, wasm-bindgen 0.2 | 서버·브라우저가 **같은 규칙**으로 글자수를 셈 |
| 도구 | uv, Ruff(둘 다 Rust 기반), ESLint, cargo clippy | — | 빠른 설치·린트 |

## 2. Python 백엔드: Django(+Ninja) vs FastAPI

| 기준 | Django + Ninja | FastAPI |
|---|---|---|
| 인증(소셜·패스키·MFA·재인증) | allauth로 거의 설정만 | 라이브러리 조합 + 직접 구현 |
| 관리자 화면 | 기본 제공 | 직접 구현 |
| ORM·마이그레이션 | 내장 | SQLAlchemy + Alembic 조립 |
| 보안 기본값 | CSRF, 클릭재킹, 보안 쿠키, HSTS, **CSP 내장(6.0+)** | 직접 설정 |
| 타입 기반 스키마·OpenAPI | Ninja(Pydantic)로 FastAPI와 비슷 | 기본 |
| 비동기 | ASGI 비동기 뷰(SSE 가능), ORM은 일부 동기 → `sync_to_async` | 처음부터 비동기 |
| 백그라운드 작업 | 6.0+ 내장 Tasks API(백엔드 교체형) | 별도(Celery 등) |

**판단: Django + Ninja.** 이 서비스의 어려운 부분은 "빠른 I/O"가 아니라 인증·권한·암호화·감사 같은 **보안 기본기**이고, Django가 이 부분을 가장 많이 덜어 줍니다. FastAPI는 나중에 AI 추론·임베딩을 별도 서비스로 뗄 때 후보입니다.

Django 6.1(2026년 8월 출시)은 Python 3.12~3.14를 지원합니다. 6.0에서 들어온 내장 CSP와 Tasks API를 이 저장소에서 사용합니다. 6.1부터 메일 설정이 `MAILERS` 사전형으로 바뀌어 그 형식을 썼습니다.

## 3. Next.js 16에서 주의할 점

- **`middleware.ts` → `proxy.ts`**: 이름이 바뀌었고 Node.js 런타임에서 동작합니다. 리다이렉트·헤더 같은 가벼운 일만 맡기고, **권한 검사는 데이터 접근 계층(Django API)에서** 합니다.
- **Cache Components 기본 사용**(create-next-app 기본값): 요청 시점 데이터(`cookies()`, `searchParams` 등)는 `<Suspense>`로 감싸야 하고, 프리렌더 중 `new Date()` 같은 값 사용에 제약이 있습니다. 시안은 목데이터라 대부분 정적으로 빌드됩니다.
- **Tailwind v4**는 `@tailwindcss/turbopack` 로더로 붙습니다(`next.config.ts`).
- 이 버전부터 프로젝트에 `AGENTS.md`가 생기고, 버전에 맞는 문서가 `node_modules/next/dist/docs/`에 함께 설치됩니다. 학습 자료보다 이 문서를 우선하세요.
- **보안 패치 체계**: 2025년 12월 React Server Components의 원격 코드 실행 취약점(CVE-2025-55182)처럼 프레임워크 수준 취약점이 실제로 나옵니다. Dependabot + 빠른 배포 파이프라인을 처음부터 둡니다.

## 4. Rust를 어떻게 쓸까

### 4.1 네 가지 방식

| 방식 | 예 | 얻는 것 | 비용 | 판단 |
|---|---|---|---|---|
| ① Rust로 만든 Python 도구 | uv, Ruff, Granian, pydantic-core, `cryptography` | 코드 한 줄 없이 속도 | 없음 | **바로 사용** |
| ② PyO3 확장 모듈 | `intro_textrules` (글자수·PII) | Python에서 함수처럼 호출, 메모리 안전 | maturin 빌드, 플랫폼별 wheel | **채택** |
| ③ WebAssembly | 같은 크레이트를 브라우저·크롬 확장에서 | 서버와 같은 결과를 즉시 | 번들 크기, CSP `'wasm-unsafe-eval'` | **채택(2단계)** |
| ④ Rust 마이크로서비스 | Axum으로 실시간 동기화, 대량 문서 변환 | 높은 동시성 | 서비스 하나 더 운영·배포 | **보류** |

웹 서버나 API 전체를 Rust로 다시 쓰는 것은 권하지 않습니다. 병목이 아닌 곳을 바꾸면 생산성만 잃습니다.

### 4.2 왜 "텍스트 규칙 엔진"인가

자소서 서비스에서 Rust가 진짜 값을 하는 곳은 **정확해야 하고, 여러 곳에서 똑같이 돌아야 하는 순수 계산**입니다.

| 같은 입력 | JS `length` | Python `len()` | 사용자 눈 |
|---|---|---|---|
| `👍🏽` (피부색 이모지) | 4 | 2 | 1 |
| 맥에서 붙여넣은 `한`(NFD) | 3 | 3 | 1 |
| `가나\n다라`, 줄바꿈 2자로 세는 사이트 | 5 | 5 | 6으로 세야 함 |
| `가😀`, 한글 2바이트 사이트 | — | — | 2 + `&#128512;`(9) = 11바이트 |

언어마다 "한 글자"의 정의가 다르기 때문에, 브라우저와 서버가 각자 구현하면 "에디터에선 700자였는데 제출하니 넘친다"가 생깁니다. 규칙을 **Rust 한 곳**에 두고 서버(PyO3)와 브라우저(WASM)가 같은 코드를 쓰면 이 문제가 구조적으로 사라집니다. 같은 크레이트에 PII 마스킹도 넣어, AI 전송 전(서버)과 붙여넣기 경고(브라우저)가 같은 규칙을 씁니다.

성능은 부차적입니다(자소서는 짧습니다). 목적은 **단일 구현**, **메모리 안전한 파서**, 그리고 나중에 iOS·Android(UniFFI)로도 같은 규칙을 가져갈 수 있는 **이식성**입니다.

### 4.3 이 저장소의 구성

```
crates/
├── textrules-core/   순수 Rust: count.rs(규칙별 글자수·바이트), normalize.rs, pii.rs
├── textrules-py/     PyO3 바인딩 → Python 모듈 intro_textrules (abi3: Python 3.12+ 공용 wheel 1개)
└── textrules-wasm/   wasm-bindgen 바인딩 + TypeScript 타입 정의
fixtures/textrules-vectors.json   세 구현이 모두 통과해야 하는 공용 테스트 벡터
apps/api/intro/textrules/         Rust 확장이 없으면 순수 Python 폴백(같은 결과)
apps/web/src/lib/text-rules/      WASM이 없으면 TS 폴백(레거시 바이트는 근사치 표시)
```

Rust 툴체인이 없어도 프로젝트 전체가 돌아가도록 **폴백**을 두고, 대신 CI에서 공용 벡터와 무작위 대조 테스트로 결과가 같다는 것을 강제합니다. Rust가 기준이고 폴백은 "Rust 없이 개발할 수 있게 하는 장치"입니다.

```bash
# Rust 테스트
cargo test -p textrules-core

# 백엔드에 Rust 엔진 설치(maturin으로 자동 빌드)
cd apps/api && uv sync --extra rust
uv run python -c "import intro_textrules as t; print(t.count('가나\n다라', newline='crlf'))"

# 브라우저용 WASM 빌드(처음 한 번: rustup target add wasm32-unknown-unknown, cargo install wasm-pack)
cd apps/web && npm run build:wasm && NEXT_PUBLIC_TEXTRULES_WASM=1 npm run dev
```

### 4.4 이번에 확인한 결과

| 검증 | 결과 |
|---|---|
| Rust 단위 테스트 + 공용 벡터 | 17개 통과, `clippy -D warnings`·`fmt` 통과 |
| PyO3 wheel 빌드 | abi3(Python 3.12+) wheel 생성, import·동작 확인 |
| Python 폴백 vs Rust 무작위 대조 | 무작위 문자열 300개 × 규칙 36가지 조합에서 결과 일치 |
| Django 전체 테스트 | SQLite 109개, PostgreSQL 113개 통과(RLS·감사 트리거·로그 가림 포함) |
| 실제 ASGI 서버 확인 | Granian(`asginl`) + PostgreSQL + Rust 확장으로 SSE 스트림·자리표시 복원·CSRF 차단(403) 확인 |
| TS 폴백 벡터 테스트 | 21개 통과(근사치 전용 5건 제외) |
| WASM 크레이트 | 호스트 타깃 `cargo check` 통과. `wasm32` 빌드는 작업 환경에서 대상 툴체인을 받을 수 없어 로컬에서 `npm run build:wasm`으로 확인 필요 |

### 4.5 주의할 점

- **PyO3 0.30**: 예전의 `extension-module` 기능 플래그가 필요 없습니다. maturin 1.9.4 이상이 빌드할 때 필요한 환경변수를 자동으로 설정합니다.
- **abi3**: `abi3-py312` 기능으로 Python 3.12 이상에서 공용으로 쓰는 wheel 하나를 만듭니다(Python 버전마다 다시 빌드하지 않음).
- **WASM**: CSP에 `'wasm-unsafe-eval'`이 있어야 WebAssembly를 컴파일할 수 있습니다. 초기화는 `init({ module_or_path })` 형식을 씁니다.
- **Docker**: 다단계 빌드로 `rust` 이미지에서 wheel을 만들고, 런타임 이미지에는 wheel만 설치합니다(런타임에 Rust 툴체인 불필요).
- **macOS**: `rustup`으로 설치하면 Apple Silicon용 툴체인이 바로 잡힙니다. `uv sync --extra rust`가 maturin을 알아서 부릅니다.

### 4.6 Rust를 아예 안 쓴다면

Python + TS 두 구현과 공용 벡터만으로도 서비스는 됩니다(이 저장소의 폴백이 그 상태). Rust를 넣는 이유는 구현을 하나로 줄이고 WASM·모바일로 넓히기 위해서입니다. 범위가 작고 경계가 분명해서, Rust를 처음 실무에 들여오는 연습 대상으로도 적당합니다.

## 참고 자료

- Django 6.1 출시: https://djangoproject.com/weblog/2026/aug/05/django-61-released
- Django 6.1 릴리스 노트(Python 3.12~3.14): https://docs.djangoproject.com/en/6.1/releases/6.1/
- Django 6.0 릴리스 노트(CSP, template partials, Tasks): https://docs.djangoproject.com/id/6.1/releases/6.0/
- Next.js 16 proxy: https://nextjs.org/docs/app/getting-started/proxy.md
- django-allauth 패스키 설정: https://docs.allauth.org/en/dev/mfa/configuration.html
- PyO3 빌드·배포 가이드(`PYO3_BUILD_EXTENSION_MODULE`): https://pyo3.rs/latest/building-and-distribution.html
- Vercel, React2Shell 보안 공지: https://vercel.com/react2shell
