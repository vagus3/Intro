# 설계 결정 기록(ADR)

큰 결정을 내린 이유를 남겨 둡니다. 결정을 바꾸면 기존 문서를 지우지 말고 상태를 "대체됨"으로 바꾼 뒤 새 ADR을 추가하세요.

| 번호 | 결정 | 상태 |
|---|---|---|
| [0001](0001-web-first-pwa.md) | 웹 먼저, PWA, 네이티브는 조건부로 Expo | 채택 |
| [0002](0002-django-ninja-modular-monolith.md) | Django + Ninja 모듈형 모놀리스 | 채택 |
| [0003](0003-rust-textrules-core.md) | 텍스트 규칙 엔진을 Rust 한 크레이트로(PyO3 + WASM) | 채택 |
| [0004](0004-envelope-encryption-per-user-keys.md) | 사용자별 키 봉투 암호화 + RLS | 채택 |
| [0005](0005-no-credentials-no-crawling.md) | 타 사이트 비밀번호 저장·서버 크롤링 금지, 브라우저 확장 사용 | 채택 |
| [0006](0006-passwordless-bff-session.md) | 비밀번호 없는 로그인 + BFF 세션 쿠키 | 채택 |
| [0007](0007-server-resume-storage.md) | 로그인한 사용자의 이력서를 서버에 봉인 문서로 저장 | 채택 |
| [0008](0008-support-inquiries-operator-access.md) | 고객센터 문의는 봉인하지 않고 운영자 전용 RLS 경로로 읽음 | 채택 |
