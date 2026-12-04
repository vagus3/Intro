//! # textrules-core
//!
//! 자소서 플랫폼의 "텍스트 규칙"을 한 곳에서 구현하는 크레이트입니다.
//!
//! - [`count`]: 사이트별 규칙(공백 포함/제외, 줄바꿈 1자/2자, UTF-8/CP949/Shift_JIS 바이트)에 맞춘 글자수 계산
//! - [`normalize`]: 계산 전 정규화(줄바꿈 통일, NFC, 보이지 않는 문자 제거)
//! - [`pii`]: 연락처·주민번호·이메일 등 개인정보 탐지와 LLM 전송 전 마스킹/복원
//!
//! 같은 코드를 **브라우저(WASM)** 와 **서버(Python, PyO3)** 에서 그대로 사용하므로
//! 에디터에 보이는 글자수와 서버 검증 결과가 어긋나지 않습니다.
//! JS의 `str.length`(UTF-16)와 Python의 `len()`(코드 포인트)이 서로 다르게 세는 문제를
//! 단일 구현으로 없애는 것이 이 크레이트의 존재 이유입니다.

pub mod count;
pub mod normalize;
pub mod pii;

pub use count::{
    ByteEncoding, CountRule, Counts, Limit, LimitBasis, LimitStatus, NewlineMode, Unit, count,
    evaluate, is_whitespace,
};
pub use normalize::{normalize, unify_newlines};
pub use pii::{MaskToken, Masked, PiiKind, PiiMatch, mask, scan, unmask};
