//! 사이트별 규칙에 맞춘 글자수·바이트 계산.
//!
//! 채용 사이트마다 "글자수"의 정의가 다릅니다.
//! - 공백 포함인가, 제외인가
//! - 줄바꿈을 1자로 세는가, 2자(CRLF)로 세는가
//! - 바이트 제한이라면 UTF-8(한글 3바이트)인가, CP949/EUC-KR(한글 2바이트)인가
//! - "한 글자"가 사용자에게 보이는 글자(grapheme)인가, 코드 포인트인가, UTF-16 단위(JS `length`)인가
//!
//! 이 차이를 [`CountRule`] 하나로 표현하고, 실제 사이트 규칙은 DB의 "사이트 프로필"로 관리합니다.

use encoding_rs::{EncoderResult, Encoding};
use serde::{Deserialize, Serialize};
use unicode_segmentation::UnicodeSegmentation;

/// "한 글자"를 무엇으로 볼 것인가.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Unit {
    /// 사용자에게 보이는 글자(확장 grapheme cluster). 👍🏽 = 1자
    #[default]
    Grapheme,
    /// 유니코드 코드 포인트(Python `len()`과 동일). 👍🏽 = 2자
    CodePoint,
    /// UTF-16 코드 유닛(JS `str.length`, HTML `maxlength`와 동일). 👍🏽 = 4자
    Utf16,
}

/// 줄바꿈 한 번을 몇 글자로 셀 것인가.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum NewlineMode {
    /// `\n` = 1자
    #[default]
    Lf,
    /// `\r\n` = 2자 (폼 제출 시 CRLF로 변환해 세는 사이트)
    Crlf,
}

/// 바이트 제한을 계산할 인코딩.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ByteEncoding {
    /// 한글 3바이트
    #[default]
    Utf8,
    /// CP949/EUC-KR(WHATWG "EUC-KR" = windows-949). 한글 2바이트, 표현 불가 문자는 `&#NNNN;`
    Cp949,
    /// Shift_JIS(WHATWG). 일본 사이트용
    ShiftJis,
}

/// 글자수 계산 규칙. 사이트 프로필 하나가 이 값 하나에 대응합니다.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(default)]
pub struct CountRule {
    pub unit: Unit,
    pub newline: NewlineMode,
    pub encoding: ByteEncoding,
    /// 계산 전 [`crate::normalize`] 적용 여부. 끄더라도 줄바꿈 표현 통일은 항상 합니다.
    pub normalize: bool,
}

impl Default for CountRule {
    fn default() -> Self {
        Self {
            unit: Unit::Grapheme,
            newline: NewlineMode::Lf,
            encoding: ByteEncoding::Utf8,
            normalize: true,
        }
    }
}

/// 계산 결과.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct Counts {
    /// 공백·줄바꿈 포함 글자수
    pub chars_with_spaces: usize,
    /// 공백류([`is_whitespace`]) 전부 제외 글자수
    pub chars_without_spaces: usize,
    /// [`CountRule::encoding`] 기준 바이트 수 (줄바꿈 규칙 반영)
    pub bytes: usize,
    /// 줄 수 (빈 문자열은 0)
    pub lines: usize,
    /// 해당 인코딩으로 표현할 수 없는 문자 수 (UTF-8은 항상 0). 0보다 크면 사이트에서 깨질 수 있음
    pub unencodable: usize,
    /// 단어 수: 공백류로 나뉜 덩어리 수(영어 양식의 "500 words" 제한용)
    #[serde(default)]
    pub words: usize,
}

/// 공백류 판정. 유니코드 `White_Space` 속성과 같은 집합을 명시적으로 나열합니다.
///
/// 언어마다 기본 공백 정의가 달라서(JS `\s`는 U+FEFF 포함·U+0085 제외, Python `isspace()`는
/// U+001C~U+001F 포함) 브라우저·서버 구현이 같은 결과를 내도록 목록을 고정했습니다.
pub fn is_whitespace(c: char) -> bool {
    matches!(
        c,
        '\u{0009}'..='\u{000D}'
            | '\u{0020}'
            | '\u{0085}'
            | '\u{00A0}'
            | '\u{1680}'
            | '\u{2000}'..='\u{200A}'
            | '\u{2028}'
            | '\u{2029}'
            | '\u{202F}'
            | '\u{205F}'
            | '\u{3000}'
    )
}

fn unit_len(s: &str, unit: Unit) -> usize {
    match unit {
        Unit::Grapheme => s.graphemes(true).count(),
        Unit::CodePoint => s.chars().count(),
        Unit::Utf16 => s.encode_utf16().count(),
    }
}

/// `&#NNNN;` 형태(10진 숫자 문자 참조)의 길이. 레거시 인코딩 폼에서 표현 불가 문자가 이렇게 전송됩니다.
fn ncr_len(c: char) -> usize {
    let mut n = c as u32;
    let mut digits = 1;
    while n >= 10 {
        n /= 10;
        digits += 1;
    }
    digits + 3 // "&#" + digits + ";"
}

/// 레거시 인코딩 바이트 수와 표현 불가 문자 수.
fn legacy_len(text: &str, encoding: &'static Encoding) -> (usize, usize) {
    let mut encoder = encoding.new_encoder();
    let mut total = 0usize;
    let mut unencodable = 0usize;
    let mut out = [0u8; 16];
    let mut tmp = [0u8; 4];
    for c in text.chars() {
        if c.is_ascii() {
            total += 1;
            continue;
        }
        let s = c.encode_utf8(&mut tmp);
        let (result, _read, written) =
            encoder.encode_from_utf8_without_replacement(s, &mut out, false);
        match result {
            EncoderResult::InputEmpty => total += written,
            EncoderResult::Unmappable(ch) => {
                unencodable += 1;
                total += written + ncr_len(ch);
            }
            // 16바이트 버퍼에 한 글자가 안 들어가는 인코딩은 없습니다.
            EncoderResult::OutputFull => unreachable!("16-byte buffer is enough for one char"),
        }
    }
    (total, unencodable)
}

/// 규칙에 따라 글자수·바이트를 계산합니다.
pub fn count(text: &str, rule: &CountRule) -> Counts {
    let prepared = if rule.normalize {
        crate::normalize::normalize(text)
    } else {
        crate::normalize::unify_newlines(text)
    };
    let t = prepared.as_str();

    let newlines = t.bytes().filter(|&b| b == b'\n').count();
    let extra_per_newline = match rule.newline {
        NewlineMode::Lf => 0,
        NewlineMode::Crlf => newlines,
    };

    let chars_with_spaces = unit_len(t, rule.unit) + extra_per_newline;
    let without: String = t.chars().filter(|&c| !is_whitespace(c)).collect();
    let chars_without_spaces = unit_len(&without, rule.unit);
    let words = t
        .split(is_whitespace)
        .filter(|part| !part.is_empty())
        .count();

    let (bytes, unencodable) = match rule.encoding {
        ByteEncoding::Utf8 => (t.len(), 0),
        ByteEncoding::Cp949 => legacy_len(t, encoding_rs::EUC_KR),
        ByteEncoding::ShiftJis => legacy_len(t, encoding_rs::SHIFT_JIS),
    };

    Counts {
        chars_with_spaces,
        chars_without_spaces,
        bytes: bytes + extra_per_newline,
        lines: if t.is_empty() { 0 } else { newlines + 1 },
        unencodable,
        words,
    }
}

/// 제한 기준.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LimitBasis {
    #[default]
    WithSpaces,
    WithoutSpaces,
    Bytes,
    Words,
}

/// 문항의 분량 제한. 예: `{ max: 700, basis: with_spaces }`
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Limit {
    pub max: usize,
    #[serde(default)]
    pub min: Option<usize>,
    #[serde(default)]
    pub basis: LimitBasis,
}

/// 제한 대비 상태.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct LimitStatus {
    pub used: usize,
    pub max: usize,
    /// 남은 분량(초과 시 음수)
    pub remaining: i64,
    pub over: bool,
    pub under: bool,
    /// used / max (max가 0이면 0)
    pub ratio: f64,
}

/// 계산 결과를 제한과 비교합니다.
pub fn evaluate(counts: &Counts, limit: &Limit) -> LimitStatus {
    let used = match limit.basis {
        LimitBasis::WithSpaces => counts.chars_with_spaces,
        LimitBasis::WithoutSpaces => counts.chars_without_spaces,
        LimitBasis::Bytes => counts.bytes,
        LimitBasis::Words => counts.words,
    };
    LimitStatus {
        used,
        max: limit.max,
        remaining: limit.max as i64 - used as i64,
        over: used > limit.max,
        under: limit.min.is_some_and(|min| used < min),
        ratio: if limit.max == 0 {
            0.0
        } else {
            used as f64 / limit.max as f64
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rule() -> CountRule {
        CountRule::default()
    }

    #[test]
    fn crlf_counts_newline_twice_everywhere() {
        let r = CountRule {
            newline: NewlineMode::Crlf,
            ..rule()
        };
        let c = count("가나\n다라", &r);
        assert_eq!(c.chars_with_spaces, 6);
        assert_eq!(c.chars_without_spaces, 4);
        assert_eq!(c.bytes, 4 * 3 + 2);
    }

    #[test]
    fn ncr_length_matches_decimal_reference() {
        assert_eq!(ncr_len('😀'), "&#128512;".len());
        assert_eq!(ncr_len('é'), "&#233;".len());
    }

    #[test]
    fn evaluate_reports_overflow() {
        let c = count("가나다라마", &rule());
        let s = evaluate(
            &c,
            &Limit {
                max: 4,
                min: None,
                basis: LimitBasis::WithSpaces,
            },
        );
        assert!(s.over);
        assert_eq!(s.remaining, -1);
    }

    #[test]
    fn evaluate_reports_minimum() {
        let c = count("가나", &rule());
        let s = evaluate(
            &c,
            &Limit {
                max: 10,
                min: Some(5),
                basis: LimitBasis::WithoutSpaces,
            },
        );
        assert!(s.under);
        assert!(!s.over);
    }

    #[test]
    fn rule_deserializes_with_defaults() {
        let r: CountRule = serde_json::from_str(r#"{"encoding":"cp949"}"#).unwrap();
        assert_eq!(r.encoding, ByteEncoding::Cp949);
        assert_eq!(r.unit, Unit::Grapheme);
        assert!(r.normalize);
    }
}
