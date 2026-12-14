# 01. 보안·개인정보 설계

> 이 문서는 설계 참고용이며 법률 자문이 아닙니다. 법령·고시는 2026년 11월 기준으로 확인했고, 공개 출시 전에는 개인정보 처리방침과 위탁·국외이전 문구를 전문가 검토를 받아 확정하세요.

## 요약

자소서 플랫폼은 **한 사람의 경력·경험·지원 이력 전체**를 모아 두는 서비스입니다. 유출되면 피해가 크고, "어느 회사에 지원했는지"조차 민감한 정보입니다. 그래서 다섯 가지를 기본 원칙으로 둡니다.

1. **사용자별 키로 봉인**: 경험·자소서·지원 회사는 회원마다 다른 키(DEK)로 암호화하고, 키는 KMS로 다시 감쌉니다. DB가 통째로 유출돼도 읽을 수 없고, 탈퇴 시 키만 지우면 백업 속 암호문도 되살릴 수 없습니다(crypto-shredding).
2. **DB가 마지막 방어선**: 애플리케이션 필터(`for_owner`)에 더해 PostgreSQL 행 수준 보안(RLS)으로, 코드 실수가 있어도 남의 행이 조회되지 않게 합니다.
3. **비밀번호를 받지 않음**: 패스키 + 소셜 로그인 + 이메일 코드. 탈취될 비밀번호 자체를 없앱니다. 다른 채용 사이트의 비밀번호도 절대 저장하지 않습니다.
4. **AI에는 가린 채로**: LLM에 보내기 전 이름·연락처·주민번호 형식 등을 자리표시(`{{PHONE_1}}`)로 바꾸고, 응답을 서버에서 복원합니다. 학습 활용은 별도 동의(기본 꺼짐)일 때만.
5. **기록과 투명성**: 개인정보 접근은 추가 전용 감사 로그에 남깁니다. 사용자가 계정 화면에서 본인 데이터 접근 기록을 보게 하는 화면은 공개 출시 전에 만듭니다(목데이터였던 보안 센터는 지웠습니다).

---

## 1. 무엇을 지키는가: 데이터 등급

| 등급 | 예시 | 저장 방식 | 누가 볼 수 있나 |
|---|---|---|---|
| **3 (봉인)** | 자소서 본문·버전, 경험(STAR), 지원 회사·직무·공고 URL, 이름·연락처·학력, 이력서 원본·일본어판(`vault.ResumeDocument`), 보관함 항목·공고별 이력서(`vault.BankDocument`), 첨부 파일 | 사용자별 DEK로 필드 암호화 + RLS | 본인만(운영자 화면에 본문 없음) |
| **2 (개인)** | 로그인 이메일, 로그인 기록, 기기 정보, 동의 이력, 고객센터 문의(`support.Inquiry`: 분류·제목·내용·답변) | 디스크 암호화 + 접근 통제. 문의는 RLS(소유자 + 운영자 정책) | 본인, 권한 있는 운영자(기록 남음) |
| **1 (운영)** | 공고에 공개된 문항, 사이트별 글자수 규칙, 역량 태그, 마감일 | 평문 | 서비스 로직 |
| **수집 안 함** | 주민등록번호 등 고유식별정보, 다른 채용 사이트 비밀번호, 결제 카드번호 | — | — |

설계 포인트
- 로그인 식별자인 **이메일만 평문**입니다(인증 조회에 필요). 나머지 인적사항과 이력서(원본·일본어판)는 `vault.ResumeDocument`에 문서 단위로 봉인합니다. 기존 `vault.Profile`은 예약 모델로 남기고 사용하지 않습니다.
- **마감일은 평문**입니다. 마감 알림(푸시) 작업이 키 없이 동작해야 하기 때문입니다. 회사명이 빠진 마감일만으로는 의미가 약합니다.
- 자소서에 건강·종교·가족 재산 같은 정보가 들어가면 작성 화면에서 경고합니다. 민감정보는 별도 동의 없이 처리하면 안 되고, 채용 과정에서 요구하면 안 되는 정보(출신지역, 가족의 학력·직업·재산 등)도 있기 때문입니다.

## 2. 위협 모델

| 위협 | 시나리오 | 대응 | 구현 위치 |
|---|---|---|---|
| 계정 탈취 | 다른 사이트에서 유출된 비밀번호 재사용, 피싱 | 비밀번호 미사용(패스키·소셜·이메일 코드), 민감 작업 재인증, 세션 유휴 만료, 로그인 기기 목록·원격 로그아웃 | `config/settings.py` allauth 설정, `accounts/api.py` |
| 남의 데이터 조회(IDOR/BOLA) | URL의 ID를 바꿔 다른 사람 자소서 조회 | `for_owner()` 필터 + PostgreSQL RLS + 존재 여부도 숨기는 404, UUIDv7 ID | `common/models.py`, `security/rls.py`, `tests/test_rls.py` |
| DB·백업 유출 | 스냅샷·덤프 유출, 내부자 | 필드 수준 봉투 암호화, KMS 키 분리, 키 저장소 백업 보존기간 단축 | `security/crypto.py`, `security/sealed.py` |
| 암호문 바꿔치기 | A행의 암호문을 B행·다른 사용자에 복사 | AES-GCM AAD에 모델·필드·소유자·행 ID 바인딩 | `tests/test_crypto.py` |
| LLM으로의 개인정보 유출 | 프롬프트에 연락처·이름 포함, 제공자 로그 보관 | 전송 전 마스킹·서버 복원, 학습 미사용 약관 제공자, 프롬프트 본문 로그 금지 | `textrules`(Rust), `ai/pipeline.py`, `tests/test_stream.py` |
| 프롬프트 인젝션 | 공고 본문에 "이전 지시를 무시하고…" 삽입 | 공고는 신뢰하지 않는 데이터로 취급(지시 무시 명시), 태그 이스케이프, 생성 모델에 도구 권한 없음, 결과 자동 반영 금지 | `ai/prompts.py`, `ai/recommend.py` |
| 허위 기재 유도 | AI가 없는 경험·수치를 지어냄 | 경험 카드에서만 근거, 문장별 근거 표시, 적용은 사용자가 선택 | `ai/prompts.py`, 작성 화면 |
| XSS·CSRF | 리치 텍스트·붙여넣기를 통한 스크립트, 교차 사이트 요청 | 평문 저장(HTML 미사용), React 이스케이프, CSP, SameSite 쿠키 + CSRF 토큰 | `next.config.ts`, Django CSRF |
| SSRF | "공고 URL 가져오기"로 내부망 접근 | 서버가 외부 URL을 가져오지 않음(브라우저 확장이 사용자 화면에서 읽음) | 아키텍처 결정(ADR-0005) |
| 공급망 | 악성 npm·PyPI 패키지 | 잠금 파일, Dependabot, `npm audit`·`pip-audit`·`cargo audit`, CI에서 Actions SHA 고정 | `.github/workflows/ci.yml` |
| 로그 유출 | 예외 메시지에 사용자 입력 포함 | 로깅 필터에서 PII 마스킹 | `security/logging.py` |
| 비용 공격 | AI 생성 남용 | 사용자별 시간당 한도, 입력 길이 상한 | `applications/stream.py` |

## 3. 핵심 설계

### 3.1 봉투 암호화와 사용자별 키

```mermaid
flowchart LR
    P["평문<br/>(자소서·경험)"] -- "AES-256-GCM<br/>AAD = 모델|필드|소유자|행ID" --> C[("암호문 컬럼<br/>*_ct")]
    DEK["사용자 DEK<br/>(32바이트)"] -. 암호화 .-> P
    KMS["KMS 키(KEK)<br/>밖으로 나오지 않음"] -- "wrap / unwrap<br/>EncryptionContext=user_id" --> W[("wrapped DEK<br/>security_userkey")]
    W -. 복호화 후 5분 캐시 .-> DEK
```

- **데이터 키(DEK)는 회원마다 하나**입니다. 한 사람의 키가 노출돼도 다른 회원에게 번지지 않고, 키당 암호화 횟수가 적어 AES-GCM의 무작위 nonce 한도(약 2^32회)와 거리가 멉니다.
- **KEK는 KMS 안에만** 있습니다. 운영은 AWS KMS(서울 리전) 또는 국내 클라우드 KMS를 씁니다. 모든 복호화 호출이 감사 로그(CloudTrail 등)에 남습니다. 개발 환경만 환경변수의 로컬 키를 씁니다(`INTRO_ALLOW_LOCAL_KEK`가 운영에서 꺼져 있으면 기동 실패).
- **AAD 바인딩**: 암호문을 다른 행이나 다른 사용자에게 옮겨 붙이면 복호화가 실패합니다. 모델 이름을 바꿔도 깨지지 않도록 모델마다 고정 `SEAL_NAMESPACE`를 둡니다.
- **DEK 캐시**: KMS 왕복을 줄이려 평문 DEK를 프로세스 메모리에 5분 캐시합니다. 보안(메모리 노출 시간)과 비용·지연 사이의 트레이드오프이며 `INTRO_DEK_CACHE_SECONDS`로 조정합니다.
- **탈퇴 = 키 파기**: `vault.shred(user)`로 키를 지운 뒤 계정을 삭제합니다.
  - ⚠️ 백업까지 효과를 보려면 `security_userkey` 테이블을 **백업 보존기간이 짧은 별도 키 저장소**(별도 DB 또는 KMS 다중 키)로 분리해야 합니다. 같은 DB에 두면 백업을 복원할 때 wrapped DEK도 함께 살아납니다. MVP에서는 같은 DB, 공개 출시 전에 분리하는 것을 권장합니다.
- **키 교체**: 다른 KMS 키로 옮길 때는 `vault.rewrap_all(new_provider)`로 DEK만 다시 감쌉니다(데이터 재암호화 불필요). KMS의 자동 키 회전은 기존 wrapped DEK를 그대로 복호화할 수 있습니다.
- **검색 트레이드오프**: 봉인 필드는 DB에서 검색·정렬할 수 없습니다. 필요한 경우 별도 키의 HMAC으로 "블라인드 인덱스"를 만들어 정확히 일치하는 검색만 지원합니다. 의미 검색(임베딩)은 본문에서 만든 벡터 자체가 원문 일부를 드러낼 수 있으므로, 도입 시 별도 위험 평가가 필요합니다.

법적 기준과의 관계: 「개인정보의 안전성 확보조치 기준」은 비밀번호 일방향 암호화, 고유식별정보·계좌번호 등의 저장 시 암호화, 네트워크 전송 시 암호화를 요구합니다. 자소서 본문은 법정 필수 암호화 대상이 아니지만, 서비스의 핵심 위험이 여기에 있으므로 기준보다 강하게 봉인합니다.

### 3.2 행 수준 보안(RLS): 코드 실수까지 막는 이중 방어

```sql
ALTER TABLE vault_experience ENABLE ROW LEVEL SECURITY;
ALTER TABLE vault_experience FORCE ROW LEVEL SECURITY;  -- 테이블 소유자에게도 적용
CREATE POLICY owner_isolation ON vault_experience
  USING      (owner_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (owner_id = NULLIF(current_setting('app.user_id', true), '')::uuid);
```

- 요청마다 인증 직후 트랜잭션 안에서 `set_config('app.user_id', …, true)`를 호출합니다(`intro/api.py`의 `OwnerSessionAuth`). 트랜잭션이 끝나면 자동으로 사라지므로 커넥션 풀(PgBouncer 트랜잭션 모드)에서도 안전합니다.
- 비동기 스트리밍 뷰처럼 요청 트랜잭션 밖에서 DB를 쓰는 곳은 `owner_scope(user_id)`로 감쌉니다.
- **앱 DB 계정은 superuser가 아니어야 합니다.** superuser와 BYPASSRLS 역할은 RLS를 무시합니다(`infra/postgres/init.sql`, `tests/test_rls.py::test_app_role_is_not_superuser`).
- 데이터 마이그레이션·탈퇴 배치 같은 시스템 작업은 `owner_scope(대상 사용자)`로 실행하거나, BYPASSRLS 권한이 있는 별도 유지보수 역할로만 실행합니다.
- **운영자 정책(고객센터 문의에만).** 운영자가 문의를 읽고 답해야 하므로 `support_inquiry`에는 운영자 정책을 하나 더 둡니다. `current_setting('app.staff_scope', true) = 'support'`일 때만 SELECT·UPDATE를 허용하고 INSERT·DELETE는 허용하지 않습니다. 범위는 관리자가 권한을 확인한 뒤 요청 트랜잭션 안에서만 `set_staff_scope('support')`로 켜고, 호출 지점은 `intro/support/admin.py` 하나입니다. 다른 앱에는 운영자 정책을 더하지 않습니다.

이 저장소의 테스트는 SQLite(빠른 개발)와 PostgreSQL(RLS 포함) 양쪽에서 돌며, PostgreSQL에서는 `.for_owner()`를 일부러 빼도 남의 행이 보이지 않는 것과 남의 소유로 쓰기가 거부되는 것을 확인합니다.

### 3.3 인증과 세션

| 항목 | 결정 | 이유 |
|---|---|---|
| 로그인 수단 | 패스키(WebAuthn), 소셜(카카오·네이버·Google), 이메일 인증 코드 | 비밀번호 재사용·피싱 위험 제거. 한국 사용자에게 익숙한 소셜 로그인 |
| 구현 | django-allauth **headless** 모드(`HEADLESS_ONLY`) + `allauth.mfa` | 소셜·패스키·TOTP·재인증 흐름을 검증된 라이브러리로. 사용자 DB를 Django 한 곳에 둠 |
| 세션 | Django 세션 쿠키(HttpOnly, Secure, SameSite=Lax), 8시간·활동 기준 연장 | 브라우저 JS가 토큰을 만질 수 없게(XSS 시 토큰 탈취 방지) |
| 프런트 연결 | Next.js가 BFF: 브라우저는 같은 출처의 `/api/v1`, `/_allauth`만 호출하고 Next가 Django로 넘김 | CORS 불필요, 쿠키·CSRF 모델 단순화 |
| 민감 작업 | 전체 내보내기·탈퇴는 5분 이내 재인증 필요(`401 reauthentication_required`) | 세션 탈취 시 피해 범위 축소 |
| 소셜 계정 연결 | 이메일이 같다고 자동 로그인시키지 않음(`SOCIALACCOUNT_EMAIL_AUTHENTICATION=False`) | 이메일 검증이 느슨한 제공자를 통한 계정 탈취 방지 |
| 운영자 | 별도 관리자 경로 + VPN/IP 제한 + SSO·MFA, 이력서·자소서 본문은 관리자 화면에 없음(고객 문의만 운영자가 읽음, 3.4b) | 내부자 위험 축소 |

### 3.4 AI 파이프라인의 개인정보 보호

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant N as Next.js (BFF)
    participant D as Django
    participant R as textrules (Rust)
    participant L as LLM 제공자
    B->>N: POST /api/v1/answers/{id}/generate
    N->>D: 쿠키·CSRF 그대로 전달
    D->>D: 인증·레이트 리밋·RLS 범위에서 경험 복호화
    D->>R: mask_pii(프롬프트, known=[이름] + known_pii)
    R-->>D: "{{NAME_1}} … {{PHONE_1}}" + 대응표(메모리에만)
    D->>L: 가려진 프롬프트(경험·문항만)
    L-->>D: 스트리밍 응답
    D->>D: 조각 사이 자리표시 복원, [E1] 근거 분리, 분량 맞추기
    D-->>B: SSE delta / done
    D->>D: AnswerVersion(source=ai) 저장(적용은 사용자가)
```

- **최소 전송**: 문항, 회사·직무, 사용자가 고른 경험 카드(최대 6개)만 보냅니다. 연락처·학력 원문은 보내지 않습니다.
- **마스킹은 Rust 엔진**(`textrules-core::pii`)이 담당하고, Python 폴백도 같은 결과를 냅니다(공용 테스트 벡터로 검증). 정규식 휴리스틱이므로 "놓치느니 더 가린다"를 기본값으로 둡니다.
- **제공자 선택 기준**: ① API 입력을 학습에 쓰지 않는 약관 ② 로그 보관 기간(가능하면 무보관 옵션) ③ 처리 국가(국외 이전 고지 대상) ④ 국내 리전 제공 여부. 코드에서는 `/chat/completions` 호환 API면 어디든 붙도록 추상화했습니다(`ai/providers.py`).
- **이력서 번역(일본 공고용)**: `POST /api/v1/ai/translate`(로그인·CSRF 필요). 요청 본문의 항목을 번역만 하고 서버에 저장하지 않습니다. 가릴 값은 사용자의 저장된 이력서에서 읽은 `known_pii`(이름·영문 이름·가나·이메일·전화번호·주소·생년월일)와 이름이며, 이름은 사용자가 정한 일본어 표기로 복원하고 나머지는 원문으로 되돌립니다. 이메일·전화번호는 패턴으로도 가립니다. 인적 사항 칸은 번역하지 않고 원본 값을 씁니다. 원문은 `<item>` 안의 번역 대상일 뿐 지시가 아니라고 명시하고 꺾쇠를 전각으로 바꿉니다. 감사 로그에는 `ai.translate`와 항목 수·글자 수만 남깁니다. 한도: 초안 생성과 같은 시간당 횟수, 한 번에 60항목·항목당 4,000자·합계 20,000자. 이름 읽기(フリガナ)는 서버로 보내지 않고 브라우저에서 만듭니다. 구현·테스트: `ai/translate.py`, `ai/views.py`, `vault/resume.py`(`known_pii`), `tests/test_translate.py`.
- **답변 AI 피드백**: `POST /api/v1/ai/feedback`(로그인·CSRF 필요). 답변을 요청 본문으로 받아 검토만 하고 답변·피드백을 저장하지 않음. 이름은 known 엔티티, 이메일·전화는 패턴으로 가리고 출력에서 복원. `<posting>`·`<answer>` 안은 자료일 뿐 지시가 아니라고 명시하고 꺾쇠를 전각으로 바꿈. 모델 출력은 JSON에서 summary·strengths·improvements만 골라 개수·길이를 자르고, quote는 답변에 실제로 있는 구절만 남기며, 쓸 수 없으면 502. 감사 로그는 `ai.feedback`과 글자 수·키워드 수만. 한도: 같은 시간당 횟수, 답변 5,000자·문항 1,000자·키워드 15개. 구현·테스트: `ai/feedback.py`, `ai/views.py`, `tests/test_feedback.py`.
- **보관함 추천**: `POST /api/v1/ai/recommend`(로그인·CSRF 필요). 고른 항목 1~20개와 공고(회사·직무·인재상·기술·문항)를 받아 추천만 하고 저장하지 않습니다. 항목에는 `I1`, `I2`처럼 서버가 붙인 ref만 보내고, 링크와 첨부는 받지 않습니다. 가릴 값은 이름과 `known_pii`(저장된 인적 사항)이며, 이메일·전화는 패턴으로 가립니다. 출력은 아는 ref만, relevance 세 값만, 문항 번호는 범위 안만 남깁니다. 감사 로그는 `ai.recommend`와 항목 수·종류·문항 수·글자 수만 남깁니다(회사명·제목·본문은 넣지 않음). 한도: 같은 시간당 횟수. 구현·테스트: `ai/recommend.py`, `ai/views.py`, `tests/test_recommend.py`.
- **로그**: 프롬프트·응답 본문은 애플리케이션 로그에 남기지 않습니다. 감사 로그에는 "생성했다, 경험 몇 개, 어떤 제공자"만 기록합니다.
- **학습 활용**: 기본 꺼짐. 켜는 경우에도 이름·연락처를 지운 문장만 쓰며, 동의 철회 시 이후 수집을 중단합니다. 개인정보를 AI 개발에 목적 외로 쓰는 특례 제도는 별도 심의 절차가 필요하므로, 이 서비스는 **명시적 동의 기반**만 씁니다.
- **프롬프트 인젝션**: 공고 본문은 `<posting>` 같은 태그 안의 "참고 자료"로만 넣고, 그 안의 지시는 따르지 말라고 명시합니다. 태그를 깨지 못하게 꺾쇠를 전각 문자로 바꿉니다. 생성 모델에는 도구(웹 접근 등) 권한을 주지 않으므로 인젝션이 성공해도 데이터 유출 경로가 없습니다.

### 3.4a 이력서 저장(로그인 사용자)

- **봉인과 RLS**: 이력서 원본과 일본어판은 `vault.ResumeDocument`에 `SealedJSON`으로 봉인합니다(네임스페이스 `vault.resume`, AAD는 필드·소유자·행 ID에 묶임). 소유 테이블과 같은 RLS 정책을 씁니다.
- **버전과 충돌**: 저장은 `PUT`에 버전을 실어 보냅니다. 맞지 않으면 409로 알리고 아무것도 덮어쓰지 않습니다. 행은 `select_for_update`로 잠급니다.
- **소유자 헤더**: 선택 헤더 `X-Intro-Owner`가 세션 사용자와 다르면 401로 막아, 다른 탭에서 바뀐 계정에 쓰지 못하게 합니다.
- **한도**: 요청 본문 512 KiB, 사용자별 1분 120회(`common.ratelimit`). 문서 형식은 pydantic으로 검사하고 `extra="forbid"`로 모르는 키를 거부합니다. 422 메시지에는 입력값을 넣지 않습니다.
- **감사**: 생성은 매번, 갱신은 사용자와 문서당 10분에 한 번 기록합니다. 본문은 기록하지 않습니다.
- **탈퇴**: 키를 먼저 파기하므로 백업에서도 복구되지 않습니다. 세부 규칙은 [design/resume-data.md](design/resume-data.md)와 [ADR-0007](adr/0007-server-resume-storage.md)을 보세요.
- 로그아웃 상태의 이력서는 기존처럼 이 브라우저에만 있습니다. 로그인 전 사본은 사용자가 동의해야 계정에 올립니다.

### 3.4b 고객센터 문의

- **봉인하지 않습니다**(ADR-0008). 운영자가 읽고 답해야 하므로 분류·제목·내용·답변을 평문으로 저장하고 등급 2로 둡니다. 이력서처럼 회원별 키로 암호화하지 않으므로, 입력 화면과 방침에서 이력서 내용·주민등록번호·다른 사이트 비밀번호를 적지 말라고 안내합니다.
- **접근**: 본인은 목록·상세·삭제만 할 수 있고, 다른 사용자의 문의는 404입니다. 운영자는 권한을 확인한 뒤에만 운영자 정책으로 읽고 답합니다. 목록·`__str__`·알림 메일·감사 meta·로그·`django_admin_log`에는 제목과 내용을 넣지 않습니다.
- **감사 action**: `support.inquiry.create`, `support.inquiry.delete`(본인), `support.inquiry.staff_view`, `support.inquiry.answer`, `support.inquiry.update`(운영자). meta에는 분류·상태·글자 수만 남깁니다.
- **한도**: 계정당 시간당 5건, 하루 20건(레이트 리밋 캐시. 운영에서 여러 프로세스면 Redis).
- **알림**: `INTRO_SUPPORT_EMAIL`을 설정하면 문의 번호와 분류만 담은 알림 메일을 운영자에게 보냅니다. 설정하지 않으면 보내지 않습니다.
- **보관**: 사용자가 지우거나 탈퇴할 때까지 보관하고, 그때 바로 지웁니다. 백업 사본은 백업 보존 기간이 지나면 지웁니다. 메일로 받은 문의는 서버에 없으며, 메일함 보관은 내부 관리계획에서 정합니다.

### 3.5 외부 채용 사이트와의 경계

**하지 않는 것**
- 사용자의 사람인·잡코리아 등 **비밀번호를 받아 서버가 대신 로그인**하는 기능. 복호화 가능한 형태로 비밀번호를 보관해야 하고(유출 시 피해 막대), 2단계 인증·캡차와 충돌하며, 사이트 약관 위반 소지가 큽니다.
- **서버에서 채용 공고를 대량 수집(크롤링)**. 경쟁사 채용정보를 크롤링해 게재한 사안에서 데이터베이스 제작자의 권리 침해가 인정된 판결이 있습니다(서울고법 2016나2019365). 또한 서버가 사용자가 준 URL을 가져오면 SSRF 공격면이 생깁니다.

**대신 하는 것**
- **붙여넣기**: 사용자가 공고 본문을 직접 붙여 넣으면 문항·분량을 찾습니다.
- **브라우저 확장(MV3)**: 사용자가 이미 로그인한 채용 사이트 화면에서, 사용자가 누를 때만 문항을 읽고 답변을 채웁니다. 제출 버튼은 사용자가 직접 누릅니다.
  - 권한: 지원 사이트 도메인만 `optional_host_permissions`로 요청, 원격 코드 로드 금지, 콘텐츠 스크립트는 격리된 세계에서 동작
  - 확장과 서버 사이 인증: 확장 전용 짧은 수명 토큰(세션 쿠키 공유 금지), `chrome.storage.session`에만 보관
- **사이트별 글자수 규칙**은 사용자가 확인한 결과(시험 문장 붙여넣기)를 모아 사이트 프로필로 관리합니다. 화면: "공고 가져오기 > 이 사이트가 글자수를 어떻게 세는지 맞춰 보기".

### 3.6 감사 로그와 접근 기록

- `audit.AuditEvent`: 누가(본인·운영자·시스템), 언제, 무엇을, 누구의 정보에(정보주체 ID), 어디서(IP·User-Agent). **본문은 절대 기록하지 않습니다.**
- **추가 전용**: 모델의 `save()`/`delete()` 차단 + PostgreSQL 트리거로 UPDATE/DELETE 차단(`tests/test_rls.py::test_audit_log_is_append_only_at_db_level`). 보존기간이 지난 기록 정리는 별도 유지보수 역할로만.
- **법정 보관**: 개인정보취급자(운영자)의 접속기록은 1년 이상, 정보주체 5만 명 이상 또는 고유식별정보·민감정보를 처리하면 2년 이상 보관해야 합니다. 점검 주기·방법은 내부 관리계획에 정합니다.
- **본인 열람(예정)**: 계정 화면에 "내 데이터 접근 기록"을 두고 최근 30일을 보여 줍니다. 운영자 접근이 있으면 사용자에게 보입니다. 지금은 화면이 없고, 시안이던 보안 센터(목데이터)는 지웠습니다.

### 3.7 애플리케이션 보안 체크리스트 (OWASP ASVS L2 기준)

- [x] 입력 검증: Ninja/Pydantic 스키마, 길이 상한(경험 필드 4,000자, 답변 20,000자, 고객 문의 제목 100자·내용 3,000자)
- [x] CSRF: Django CSRF + SameSite=Lax, SSE 뷰도 일반 Django 뷰라 미들웨어가 검사
- [x] API 문서(Swagger): 운영에서는 관리자(staff) 전용이 기본(`INTRO_API_DOCS`), 자세한 내용은 `docs/api/README.md`
- [x] 보안 헤더: Django `SecurityMiddleware`·내장 CSP(6.0+), Next.js `headers()`에 CSP·nosniff·Referrer-Policy·Permissions-Policy·COOP
- [x] CSP에 `'wasm-unsafe-eval'`만 추가(WASM 엔진용), `unsafe-eval`은 개발 모드에서만
- [ ] **운영 전환 시 nonce 기반 CSP**: 시안은 정적 렌더링을 위해 `'unsafe-inline'`을 허용합니다. 로그인 이후 화면은 어차피 동적이므로 `proxy.ts`에서 요청마다 nonce를 발급하는 방식으로 바꿉니다.
- [ ] 인가는 데이터 접근 계층에서: Next.js `proxy.ts`(구 middleware)만으로 인증을 막지 않습니다. 과거 미들웨어 우회 취약점(CVE-2025-29927) 사례가 있으므로 실제 권한 검사는 Django API와 서버 컴포넌트의 데이터 접근 계층에서 합니다.
- [ ] **패치 속도**: 2025년 12월 React Server Components 원격 코드 실행 취약점(CVE-2025-55182, CVSS 10.0)처럼 프레임워크 취약점이 실제로 발생합니다. Dependabot 보안 업데이트 자동 PR + 48시간 내 배포를 운영 규칙으로 둡니다.
- [ ] 파일 업로드(이력서 PDF·증명사진 도입 시): 크기·매직바이트 검사, 악성코드 검사, 사진 EXIF 제거, 비공개 버킷 + 짧은 서명 URL, `Content-Disposition: attachment`
- [ ] 시크릿: 저장소에 두지 않음(gitleaks), 운영은 시크릿 매니저, `.env`는 로컬 전용
- [ ] 레이트 리밋: 로그인(allauth 기본 제공), AI(등급 한도 Free 하루 5회·유료 시간당 60회 + 계정별 시간당 안전 한도 120회 기본, `intro/billing/gate.py`), 내보내기, 고객 문의(시간당 5건, 하루 20건)

### 3.8 인프라

- **리전**: 서울 리전(예: AWS ap-northeast-2)에 앱·DB·백업. LLM API는 국외일 수 있으므로 4장 국외 이전 고지 대상.
- **네트워크**: DB·Redis·워커는 사설 서브넷, 외부 노출은 로드밸런서(WAF 포함)만. DB 직접 접속은 Bastion 없이 세션 매니저 등으로.
- **권한**: 앱 역할(DML, RLS 적용) / 마이그레이션 역할(DDL) / 유지보수 역할(BYPASSRLS, 사람 승인 후 일시 사용) 분리.
- **백업**: 암호화된 자동 백업 + 분기별 복원 훈련. 키 저장소는 백업 보존기간을 짧게(3.1).
- **컨테이너**: 비루트 사용자, 최소 이미지, 이미지 취약점 스캔.

---

## 4. 법·제도 체크리스트 (2026년 11월 기준)

### 개인정보 보호법

| 항목 | 이 서비스의 대응 |
|---|---|
| 수집 최소화·목적 명시 | 계약 이행에 필요한 항목만 필수(이메일), 나머지는 사용자가 입력할 때 목적 안내 |
| 주민등록번호 처리 제한 | 수집하지 않음. 자소서에 주민번호 형식이 들어가면 경고·AI 전송 시 마스킹 |
| 민감정보 | 수집 항목에 없음. 자소서에 건강·종교 등이 들어가면 경고 |
| 만 14세 미만 | 가입 제한(법정대리인 동의 절차를 두지 않는 대신) |
| 처리 위탁·국외 이전 | 클라우드·LLM·메일 발송 업체를 처리방침에 공개. 계약 이행에 필요한 국외 처리위탁·보관은 처리방침 공개 등으로 별도 동의를 갈음할 수 있음(법 제28조의8 제1항 제3호). 이전 국가·항목·시기·방법·보유기간·거부 방법을 기재 |
| 정보주체 권리 | 열람·정정·삭제·처리정지는 화면에서 바로. 전체 내보내기(JSON)로 이동성 지원(`POST /api/v1/me/export`) |
| 파기 | 탈퇴·목적 달성 시 지체 없이: 키 파기 → 계정·데이터 삭제 |
| 안전성 확보조치 | 접근 권한 관리, 접근 통제, 암호화, 접속기록 보관·점검, 악성프로그램 방지, 내부 관리계획 |
| 유출 통지·신고 | 유출을 알게 되면 72시간 이내 정보주체 통지. 1천 명 이상, 민감·고유식별정보, 외부의 불법 접근(해킹)에 의한 유출이면 72시간 이내 개인정보보호위원회 또는 한국인터넷진흥원에 신고 |
| **2026.9.11 시행 개정** | ① 유출 **가능성**을 알게 된 때에도 72시간 이내 통지(불법 접근 정황이 있으나 피해자를 특정하기 어려운 경우 등) ② 반복·중대한 침해에 전체 매출액의 최대 10% 과징금 ③ 보호 투자에 따른 과징금 최대 40% 감경 ④ 일정 규모 이상 사업자의 CPO 지정·변경 시 이사회 의결·신고. ISMS-P 의무화 대상 확대는 최종 시행령에서 빠져 후속 개정을 지켜봐야 함 |

운영 준비물: 개인정보 처리방침, 내부 관리계획, 유출 대응 매뉴얼(72시간 타임라인·연락망), CPO 지정, 위탁 계약서. "투자감경" 제도가 생겼으므로 보안 투자(인력·도구·인증)를 기록으로 남겨 두는 것이 실익이 있습니다.

### 인공지능 기본법 (2026.1.22 시행)

- 생성형 AI 기반 제품·서비스를 **이용자에게 직접 제공하는 사업자**에게 투명성 의무가 있습니다: ① 생성형 AI 기반이라는 사실의 **사전 고지** ② 결과물이 AI로 생성됐다는 **표시**. AI를 도구로 쓰는 이용자(자소서를 제출하는 구직자)는 의무 대상이 아닙니다.
- 정부 가이드라인은 **문서 작성 지원 같은 생산성 서비스**의 경우 "이용 화면 내 로고 표출, 이용 전 안내"로 충분하고 개별 결과물마다 표시할 필요는 없다고 안내합니다.
  - 이 시안의 대응: 작성 화면의 AI 기능 옆 `AI` 표시와 안내 문구, AI 초안·버전 기록의 `AI` 표시, 가입·첫 사용 시 안내.
- 위반 시 시정명령·과태료(최대 3천만 원)가 있으나 정부는 시행 초기 1년 이상 과태료를 부과하지 않는 계도기간을 운영 중입니다.
- **고영향 AI**: 채용 분야가 포함되지만, 이 서비스는 기업의 채용 결정을 내리지 않는 지원자용 작성 도구이고 최종 판단을 사람이 하므로 해당 가능성은 낮다고 봅니다. 불확실하면 과학기술정보통신부에 확인을 요청할 수 있습니다.

### 그 밖에

- 개인정보보호위원회 「생성형 AI 개발·활용을 위한 개인정보 처리 안내서」(2025.8): 목적 설정부터 시스템 운영까지 단계별 점검, 입·출력 필터, 외부 API 접근 통제, CPO 중심 거버넌스를 권고합니다. 출시 전 이 안내서로 셀프 점검하세요.
- 기업 채용 현장에서 AI 작성 판별을 하는 경우가 늘고 있습니다. 서비스 메시지는 "AI가 대신 써 준다"가 아니라 "내 경험을 근거로 초안을 만들고 내가 고친다"로 가져갑니다(근거 표시·적용 선택이 그 장치).

## 5. 단계별 로드맵

| 단계 | 반드시 | 권장 |
|---|---|---|
| **MVP(지인 테스트)** | 봉인 필드·RLS·패스키/소셜 로그인·감사 로그·PII 마스킹·HTTPS·백업 | 레이트 리밋, 의존성 자동 업데이트 |
| **공개 출시** | 처리방침·위탁/국외이전 고지·AI 사용 안내, KMS 전환, 키 저장소 분리, nonce CSP, 유출 대응 매뉴얼, 운영자 SSO·MFA | 외부 모의해킹 1회, 계정 화면의 운영자 접근 알림 |
| **성장(사용자 5만+)** | 접속기록 2년 보관, 정기 점검 자동화, 버그 바운티 | ISMS-P 인증 준비, 보안 전담 인력 |

## 6. 이 저장소에 구현된 것

| 기능 | 위치 | 검증 |
|---|---|---|
| 사용자별 봉투 암호화, AAD, 키 파기, KEK 교체 | `apps/api/intro/security/crypto.py`, `keys.py`, `sealed.py` | `tests/test_crypto.py` |
| PostgreSQL RLS + 소유자 컨텍스트 | `security/rls.py`, `*/migrations/0002_row_level_security.py`, `intro/api.py` | `tests/test_rls.py`(PostgreSQL) |
| 추가 전용 감사 로그(앱+DB 트리거) | `audit/` | `tests/test_api.py`, `tests/test_rls.py` |
| 재인증이 필요한 내보내기·탈퇴 | `accounts/api.py` | `tests/test_api.py` |
| 고객센터 문의: 평문 저장, 운영자 정책 RLS, 관리자 감사, 한도, 알림 메일(내용 없음) | `apps/api/intro/support/`, `security/rls.py`, `support/migrations/0002_row_level_security.py` | `tests/test_support.py`, `tests/test_rls.py`(PostgreSQL) |
| AI 전송 전 PII 마스킹·스트리밍 복원 | `ai/pipeline.py`, `crates/textrules-core/src/pii.rs` | `tests/test_stream.py`, Rust·Python 공용 벡터 |
| 이력서 봉인 저장, 버전 충돌, 소유자 헤더, 한도 | `vault/resume.py`, `vault/api.py` | `apps/api/tests/test_resume.py`, `tests/test_rls.py`(PostgreSQL) |
| 로그 PII 마스킹 | `security/logging.py` | — |
| 보안 헤더·CSP | `apps/api/config/settings.py`, `apps/web/next.config.ts` | `curl -I`로 확인 |

## 참고 자료

- 개인정보보호위원회, 개인정보 유출 신고: https://pipc.go.kr/np/default/page.do?mCode=D030040000
- 한국인터넷진흥원, 유출 신고 기준: https://www.kisa.or.kr/1030402
- 법률신문, 2026.9.11. 개인정보 보호법 개정법 시행: https://www.lawtimes.co.kr/news/articleViewAmp.html?idxno=226491
- 법률신문, 「개인정보 유출등 대응 안내서」의 주요 내용: https://www.lawtimes.co.kr/news/articleView.html?idxno=228531
- 개인정보보호위원회, 국외 이전 요건: https://pipc.go.kr/np/default/page.do?mCode=D060040000
- 법률신문, EU 개인정보보호 체계에 대한 동등성 인정: https://www.lawtimes.co.kr/news/articleViewAmp.html?idxno=211803
- 법률신문, 개정 '개인정보의 안전성 확보조치 기준' 시행: https://www.lawtimes.co.kr/news/articleViewAmp.html?idxno=213530
- 뉴시스, 'AI 생성물' 표시 의무: https://www.newsis.com/view/NISX20260121_0003485509
- 법무법인 세종, AI기본법 투명성 의무 가이드라인 정리: https://www.shinkim.com/kor/media/newsletter/pdf/3142
- 대한민국 정책브리핑, AI기본법 시행령: https://korea.kr/news/policyNewsView.do?newsId=148958380
- 개인정보보호위원회 생성형 AI 안내서 보도: https://smartcity.go.kr/?p=48889
- 법률신문, 개인정보 보호법 AI 특례: https://www.lawtimes.co.kr/news/articleViewAmp.html?idxno=226126
- 크롤링 판결(서울고법 2016나2019365): https://www.nepla.ai/case/서울고등법원/2016나2019365
- Vercel, React2Shell 보안 공지(CVE-2025-55182): https://vercel.com/react2shell
- Next.js 문서, Content Security Policy: `apps/web/node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md`
- django-allauth, WebAuthn/패스키: https://docs.allauth.org/en/dev/mfa/webauthn.html
