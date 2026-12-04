# ADR-0003. 텍스트 규칙 엔진을 Rust 한 크레이트로 (PyO3 + WASM)

- 상태: 채택 (2026-11-29)

## 맥락
채용 사이트마다 글자수 정의가 다르다(공백 포함/제외, 줄바꿈 1자/2자, UTF-8/CP949 바이트, grapheme/코드 포인트/UTF-16). JS와 Python은 "한 글자"를 다르게 센다. 에디터와 서버가 다르게 세면 제출 시 초과가 발생한다.

## 결정
규칙을 `crates/textrules-core` 한 곳에 구현하고, 서버는 PyO3(`intro_textrules`), 브라우저·확장은 WASM으로 같은 코드를 쓴다. PII 탐지·마스킹도 같은 크레이트에 둔다. Rust 없이도 개발할 수 있도록 Python·TS 폴백을 두되, 공용 벡터(`fixtures/textrules-vectors.json`)와 무작위 대조 테스트로 동일성을 CI에서 강제한다.

## 결과
- 좋은 점: 구현 하나, 메모리 안전한 파서, 모바일(UniFFI)까지 이식 가능
- 감수할 점: Rust 빌드 체인(maturin, wasm-pack), 폴백 유지 비용(벡터로 통제)

## 검토한 대안
- Python·TS 각각 구현: 가능하지만 구현이 둘이라 어긋날 위험
- Rust 마이크로서비스(Axum): 지금 필요한 동시성 문제가 없음
