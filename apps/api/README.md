# apps/api — Django + Django Ninja

```bash
cp .env.example .env
uv run python manage.py genkek          # INTRO_LOCAL_KEK 값을 .env에 붙여 넣기
uv sync --group dev                     # Rust 엔진 포함: --extra rust (rustup 필요)
uv run --env-file .env python manage.py migrate
uv run --env-file .env python manage.py runserver
uv run pytest                           # PostgreSQL 환경변수를 주면 RLS 테스트까지
```

| 앱 | 역할 |
|---|---|
| `intro/security` | 사용자별 봉투 암호화(`crypto.py`), 봉인 필드(`sealed.py`), KMS 키 제공자(`keys.py`), RLS(`rls.py`), 로그 PII 마스킹 |
| `intro/audit` | 추가 전용 감사 로그 |
| `intro/accounts` | 사용자 모델, 내 계정 API(동의·내보내기·탈퇴, 재인증 필요) |
| `intro/vault` | 이력서 문서(`ResumeDocument`, 봉인 JSON·버전·409), 경험 카드(STAR), 프로필(예약) |
| `intro/applications` | 공고·문항·답변·버전, AI 생성 스트림(SSE) |
| `intro/ai` | 프롬프트, LLM 제공자(fake / OpenAI 호환), 마스킹→생성→복원 파이프라인 |
| `intro/textrules` | Rust 엔진 어댑터 + Python 폴백 |
| `intro/support` | 고객센터 문의(`Inquiry`, 평문 저장·운영자 RLS 정책), 알림 메일(내용 없음). 관리자 답변 경로: `/admin/support/inquiry/`, 권한 확인 후에만 운영자 범위를 켬(`support/admin.py`) |

API 문서(개발): http://localhost:8000/api/v1/docs

운영 서버: `granian --interface asginl config.asgi:application`
