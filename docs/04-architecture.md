# 04. 아키텍처

## 1. 한눈에 보기

```mermaid
flowchart TB
    subgraph Client["사용자 기기"]
        WEB["웹 / PWA<br/>Next.js (React 19)"]
        EXT["브라우저 확장 (MV3)<br/>지원서 칸 채우기"]
        APP["(나중에) Expo 앱"]
    end

    subgraph Edge["엣지"]
        WAF["CDN + WAF"]
    end

    subgraph App["애플리케이션 (서울 리전)"]
        NEXT["Next.js 서버<br/>SSR · BFF · 보안 헤더"]
        API["Django API (ASGI)<br/>Ninja REST · SSE · allauth headless"]
        WORKER["작업 워커<br/>Django Tasks"]
    end

    subgraph Data["데이터"]
        PG[("PostgreSQL<br/>RLS · 봉인 필드")]
        REDIS[("Redis<br/>캐시 · 레이트 리밋")]
        S3[("객체 저장소<br/>첨부 · SSE-KMS")]
        KMS["KMS<br/>KEK"]
    end

    LLM["LLM API<br/>(/chat/completions 호환)"]
    PUSH["Web Push 서비스"]

    WEB --> WAF --> NEXT
    EXT -- "확장 전용 토큰" --> WAF
    APP -.-> WAF
    NEXT -- "/api/v1 · /_allauth 재작성(같은 출처)" --> API
    API --> PG
    API --> REDIS
    API --> KMS
    API -- "PII 가린 프롬프트" --> LLM
    WORKER --> PG
    WORKER --> PUSH
    API --> S3
```

**텍스트 규칙 엔진(Rust)** 은 별도 서비스가 아니라 라이브러리로 들어갑니다.

```mermaid
flowchart LR
    CORE["crates/textrules-core<br/>글자수 · 바이트 · 정규화 · PII"]
    CORE -- "PyO3 + maturin" --> PY["Django<br/>import intro_textrules"]
    CORE -- "wasm-bindgen" --> WASM["웹 에디터 · 크롬 확장<br/>textrules_wasm.js"]
    CORE -. "UniFFI (나중에)" .-> MOBILE["iOS · Android"]
    VEC["fixtures/textrules-vectors.json<br/>공용 테스트 벡터"] --- CORE
    VEC --- PY
    VEC --- TS["TS 폴백(apps/web)"]
```

## 2. 구성 요소와 책임

| 구성 요소 | 책임 | 하지 않는 것 |
|---|---|---|
| **Next.js** (`apps/web`) | 화면(SSR·RSC), 같은 출처 BFF(`rewrites`), 보안 헤더, PWA, 브라우저 글자수 미리 계산 | 비즈니스 규칙·권한 판단의 최종 결정(→ Django) |
| **Django API** (`apps/api`) | 인증(allauth headless), 도메인 로직, 봉인·RLS, AI 파이프라인(SSE), 감사 로그, 관리자 | 화면 렌더링(관리자 제외) |
| **작업 워커** | 마감 알림 푸시, 대용량 내보내기, 탈퇴 후속 정리, 사이트 규칙 집계 | 사용자 요청 경로의 동기 처리 |
| **브라우저 확장** | 로그인된 채용 사이트에서 문항 읽기·답변 채우기 | 비밀번호 저장, 자동 제출 |
| **textrules (Rust)** | 사이트 규칙별 글자수·바이트, 정규화, PII 탐지·마스킹 | 상태 저장, 네트워크 |

## 3. 백엔드 모듈 구조: 모듈형 모놀리스

하나의 Django 프로젝트 안에서 앱 단위로 경계를 나눕니다. 소규모 팀이 운영하기 쉽고, 나중에 필요하면 AI 파이프라인처럼 부하가 다른 부분만 별도 서비스로 떼어 낼 수 있습니다.

```
apps/api/intro/
├── accounts/      사용자(UUIDv7, 이메일 로그인), 내 계정 API(동의·내보내기·탈퇴)
├── security/      봉투 암호화(crypto), 봉인 필드(sealed), 키 제공자(keys), RLS(rls), 로그 마스킹
├── audit/         추가 전용 감사 로그, 요청 컨텍스트 미들웨어
├── vault/         이력서 문서(ResumeDocument), 보관함 문서(BankDocument: 항목·공고별 이력서, 봉인 JSON·버전), 경험 카드(STAR), 프로필(예약)
├── applications/  공고, 문항(분량 규칙), 답변, 버전, AI 생성 스트림(SSE)
├── ai/            프롬프트, 제공자 추상화, 파이프라인(마스킹 → 생성 → 복원 → 분량 맞추기)
├── support/       고객센터 문의(Inquiry: 평문 + 운영자 RLS 정책), 문의 API, 새 문의 알림 메일, 운영자 화면(admin.py)
├── textrules/     Rust 엔진 어댑터 + 순수 Python 폴백
└── common/        UUIDv7, 소유 모델 베이스, 레이트 리밋
```

의존 방향: `applications → vault → security → common`, `ai → textrules`. `security`와 `audit`은 도메인 앱을 알지 않습니다.

## 4. 주요 흐름

### 4.1 로그인(패스키)

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js
    participant D as Django (allauth headless)
    B->>N: GET /_allauth/browser/v1/auth/webauthn/login (옵션 요청)
    N->>D: 재작성(같은 출처)
    D-->>B: WebAuthn 요청 옵션(challenge)
    B->>B: Touch ID / Face ID로 서명
    B->>N: POST /_allauth/browser/v1/auth/webauthn/login (서명)
    N->>D: 전달
    D-->>B: 세션 쿠키(HttpOnly, SameSite=Lax) 설정
```

### 4.2 답변 저장

`PUT /api/v1/answers/{id}` → 세션·CSRF 검사 → RLS 소유자 설정 → 소유 확인(404로 존재 숨김) → 본문 봉인 저장 → 버전 추가 → 서버 기준 글자수·분량 상태 응답. 에디터는 입력 중 TS/WASM으로 즉시 세고, 저장 응답의 서버 값과 다르면 서버 값을 표시합니다.

### 4.3 AI 초안(SSE)

`POST /api/v1/answers/{id}/generate`. 자세한 단계와 개인정보 보호 장치는 [01-security.md §3.4](01-security.md) 참고. 이벤트 형식:

```text
event: delta
data: {"text": "인턴으로 일하던 물류 스타트업에서 "}

event: done
data: {"version_id": "…", "text": "…", "counts": {...}, "status": {"over": false, ...}, "cited_experience_ids": ["…"]}
```

### 4.4 지원서 칸 채우기(브라우저 확장)

```mermaid
sequenceDiagram
    participant U as 사용자
    participant X as 확장
    participant S as 채용 사이트(로그인된 탭)
    participant A as intro API
    U->>X: 확장 버튼 클릭
    X->>S: 현재 페이지의 문항·입력칸 읽기(사용자가 누른 탭만)
    X->>A: 문항과 일치하는 답변 요청(확장 토큰)
    A-->>X: 답변 + 이 사이트의 글자수 규칙
    X->>S: 입력칸에 채우기(CRLF 등 규칙 반영)
    U->>S: 내용 확인 후 직접 제출
```

### 4.5 마감 알림

일정 작업(매시)이 마감 72·24시간 전인 지원서를 찾아 Web Push를 보냅니다. 알림 본문에는 회사명을 넣지 않습니다("마감이 하루 남은 지원서가 1건 있어요"). 잠금 화면에 지원 회사가 노출되지 않게 하기 위해서입니다.

### 4.5 이력서 저장(로그인)

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant D as Django (vault)
    B->>D: GET /api/v1/vault/resume/source (X-Intro-Owner)
    D-->>B: {version, data} (없으면 version 0)
    B->>B: 입력 (디바운스 1초, 최대 5초)
    B->>D: PUT /api/v1/vault/resume/source {version, data}
    D->>D: 세션·CSRF → 소유자 헤더 확인 → 512 KiB·문서 검증 → 행 잠금
    alt 버전 일치
        D->>D: 봉인 저장, version+1
        D-->>B: 200 {version, data}
    else 버전 불일치
        D-->>B: 409 version_conflict (아무것도 덮어쓰지 않음)
    end
```

자세한 규칙과 오류 코드는 [design/resume-data.md](design/resume-data.md)와 [ADR-0007](adr/0007-server-resume-storage.md)을 보세요.

## 5. 데이터 모델

```mermaid
erDiagram
    USER ||--|| USERKEY : "DEK(감싼 형태)"
    USER ||--o| PROFILE : "예약, 사용하지 않음"
    USER ||--o{ RESUMEDOCUMENT : "kind=source|ja"
    USER ||--o{ EXPERIENCE : owns
    USER ||--o{ JOBPOSTING : owns
    JOBPOSTING ||--o{ QUESTION : has
    QUESTION ||--|| ANSWER : has
    ANSWER ||--o{ ANSWERVERSION : history
    USER ||--o{ INQUIRY : "owns (평문, 운영자가 읽음)"
    USER ||--o{ AUDITEVENT : "subject_id"

    USER { uuid id PK "UUIDv7" string email "평문(로그인)" bool ai_training_opt_in }
    USERKEY { uuid user_id PK bytes wrapped_dek string kek_id }
    PROFILE { uuid id PK bytes data_ct "예약: 사용하지 않음" json skills }
    RESUMEDOCUMENT { uuid id PK string kind "source|ja" int version bytes data_ct "봉인 JSON" }
    EXPERIENCE { uuid id PK string kind bytes title_ct bytes star_ct json tags date started_on }
    JOBPOSTING { uuid id PK string source string status bytes company_ct bytes role_ct bytes url_ct datetime deadline "평문(알림용)" }
    QUESTION { uuid id PK int order text prompt "공개 문항" int limit_max string limit_basis json count_rule }
    ANSWER { uuid id PK bytes body_ct json cited_experience_ids }
    ANSWERVERSION { uuid id PK string source "user|ai" bytes body_ct json meta }
    INQUIRY { uuid id PK string category string subject "평문" text body "평문" string status "open|answered" text answer "답변 완료일 때만 노출" datetime answered_at }
    AUDITEVENT { bigint id PK datetime at string actor_type uuid subject_id string action json meta "본문 없음" }
```

- 소유 테이블(`PROFILE`~`ANSWERVERSION`, `RESUMEDOCUMENT`, `INQUIRY`)은 모두 `owner_id`가 있고 RLS 정책이 걸립니다. `INQUIRY`에는 운영자 정책(`support` 범위, 읽기·답변만)이 더 있습니다.
- 다음에 추가할 테이블: `SITE_PROFILE`(사이트별 글자수 규칙, 확인 횟수), `PUSH_SUBSCRIPTION`(봉인), `EXTENSION_TOKEN`(해시만 저장, 짧은 수명).

## 6. API 규약

- REST, `/api/v1` 접두사. OpenAPI 문서는 Django Ninja가 `/api/v1/docs`에 생성(운영에서는 관리자 전용이 기본, `INTRO_API_DOCS`). 명세와 보는 법은 `docs/api/README.md`.
- 남의 리소스는 403이 아니라 **404**(존재 여부도 숨김).
- 민감 작업이 재인증을 요구하면 `401 {"detail": "reauthentication_required"}` → 프런트가 allauth 재인증(패스키)을 띄운 뒤 재시도.
- 날짜·시간은 ISO 8601(UTC 저장, 화면에서 Asia/Seoul).
- ID는 UUIDv7(시간순 정렬 + 순번 추측 불가).

## 7. 배포

| 구분 | MVP(비용 우선) | 공개 출시 이후(권장) |
|---|---|---|
| Next.js | 컨테이너 1개(또는 서울 리전을 지원하는 호스팅) | 컨테이너 2개 이상 + CDN |
| Django API | 컨테이너 1개(Granian ASGI) | 컨테이너 2개 이상, 오토스케일 |
| 워커 | API 컨테이너에서 일정 작업 | 별도 워커 컨테이너 |
| DB | 관리형 PostgreSQL(자동 백업, 저장 암호화) | 다중 AZ + 읽기 복제본 |
| 키 | 개발 로컬 키 → **출시 전 KMS 필수** | KMS + 키 저장소 분리 |
| 리전 | 서울 | 서울(백업은 같은 국가 다른 AZ) |

Next.js와 Django는 **같은 리전·같은 네트워크**에 두어 BFF 재작성 왕복을 줄입니다. 로컬 개발은 `infra/docker-compose.yml`(PostgreSQL·Redis·메일 확인용 Mailpit)로 띄웁니다.

## 8. 비동기 작업

Django 6.0부터 내장된 Tasks API(`@task`, `.enqueue()`)를 씁니다. 개발은 `ImmediateBackend`(즉시 실행), 운영은 DB 또는 Redis 기반 백엔드로 바꿉니다(`TASKS` 설정만 교체). 작업 목록: 마감 알림, 내보내기 파일 생성, 탈퇴 후속 정리(첨부 삭제 등), 사이트 규칙 집계.

## 9. 관측성

- 에러 추적: Sentry 등. 전송 전 PII 마스킹(`before_send`), 요청 본문 미전송.
- 지표: AI 요청 수·비용·지연(사용자별·제공자별), 분량 초과로 끝난 생성 비율, 저장 시 서버·브라우저 글자수 불일치 건수(엔진 동일성 감시).
- 로그: 구조화 JSON, `PiiScrubFilter` 기본 적용, 보존 30~90일.

## 10. 확장 경로

| 신호 | 대응 |
|---|---|
| AI 생성이 API 지연을 끌어올림 | AI 파이프라인을 별도 서비스(같은 코드, 다른 배포)로 분리 |
| 경험이 많아져 근거 선택이 어려움 | 경험 추천(태그·키워드 → 임베딩). 임베딩도 원문 정보를 담으므로 봉인 또는 사용자별 격리 후 도입 |
| 읽기 부하 | 읽기 복제본(RLS 정책 동일 적용) |
| 사이트 규칙 수요 | 사이트 프로필을 공개 데이터셋처럼 관리(사용자 확인 횟수 기반 신뢰도) |
