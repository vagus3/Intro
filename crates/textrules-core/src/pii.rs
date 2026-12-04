//! 개인정보(PII) 탐지와 마스킹.
//!
//! LLM에 경험·문항 텍스트를 보내기 전에 연락처, 주민등록번호 등 **자소서 작성에 필요 없는
//! 직접 식별자**를 플레이스홀더(`{{PHONE_1}}`)로 바꾸고, 응답을 받은 뒤 서버에서 복원합니다.
//! 원문과 플레이스홀더의 대응표는 서버 메모리에만 머물고 외부로 나가지 않습니다.
//!
//! 정규식 기반 휴리스틱이므로 "놓치는 것보다 과하게 가리는 것"을 기본값으로 둡니다.
//! 이름·학교명처럼 문맥이 필요한 식별자는 탐지 대신 `known` 목록(프로필에 이미 있는 값)으로 처리합니다.

use regex::Regex;
use serde::{Deserialize, Serialize};
use std::sync::LazyLock;

/// 탐지 종류. 선언 순서가 겹칠 때의 우선순위입니다(위가 우선).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PiiKind {
    Email,
    /// 주민등록번호·외국인등록번호 형식
    Rrn,
    DriverLicense,
    /// 카드번호(룬 검사 통과한 13~19자리)
    Card,
    Phone,
    /// 여권번호(구형 M12345678, 신형 M123A4567)
    Passport,
}

impl PiiKind {
    pub fn label(self) -> &'static str {
        match self {
            PiiKind::Email => "EMAIL",
            PiiKind::Rrn => "RRN",
            PiiKind::DriverLicense => "DRIVER_LICENSE",
            PiiKind::Card => "CARD",
            PiiKind::Phone => "PHONE",
            PiiKind::Passport => "PASSPORT",
        }
    }

    const ALL: [PiiKind; 6] = [
        PiiKind::Email,
        PiiKind::Rrn,
        PiiKind::DriverLicense,
        PiiKind::Card,
        PiiKind::Phone,
        PiiKind::Passport,
    ];
}

/// 탐지 결과. 언어별로 편한 오프셋을 함께 제공합니다.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PiiMatch {
    pub kind: PiiKind,
    /// UTF-8 바이트 오프셋 (Rust)
    pub start: usize,
    pub end: usize,
    /// 코드 포인트 오프셋 (Python 슬라이싱)
    pub start_char: usize,
    pub end_char: usize,
    /// UTF-16 오프셋 (JS 슬라이싱)
    pub start_utf16: usize,
    pub end_utf16: usize,
    pub text: String,
}

static EMAIL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,}").unwrap()
});
static RRN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"[0-9]{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12][0-9]|3[01])[ \t]*-?[ \t]*[1-8][0-9]{6}")
        .unwrap()
});
static DRIVER_LICENSE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"[0-9]{2}-[0-9]{2}-[0-9]{6}-[0-9]{2}").unwrap());
static CARD: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"[0-9](?:[ \-]?[0-9]){12,18}").unwrap());
static PHONE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?:\+82[ \-.]?0?|0)(?:1[016789]|2|[3-6][1-5]|70|50[0-9])[ \-.)]?[0-9]{3,4}[ \-.]?[0-9]{4}")
        .unwrap()
});
static PASSPORT: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"[MSRODG](?:[0-9]{8}|[0-9]{3}[A-Z][0-9]{4})").unwrap());

fn regex_for(kind: PiiKind) -> &'static Regex {
    match kind {
        PiiKind::Email => &EMAIL,
        PiiKind::Rrn => &RRN,
        PiiKind::DriverLicense => &DRIVER_LICENSE,
        PiiKind::Card => &CARD,
        PiiKind::Phone => &PHONE,
        PiiKind::Passport => &PASSPORT,
    }
}

/// 매치 앞뒤 경계 검사. 정규식 크레이트는 lookaround가 없으므로 후처리로 확인합니다.
fn boundary_ok(kind: PiiKind, text: &str, start: usize, end: usize) -> bool {
    let before = text[..start].chars().next_back();
    let after = text[end..].chars().next();
    let blocks: fn(char) -> bool = match kind {
        PiiKind::Email => |c| c.is_ascii_alphanumeric() || "._%+-".contains(c),
        PiiKind::Passport => |c| c.is_ascii_alphanumeric(),
        _ => |c| c.is_ascii_digit(),
    };
    !before.is_some_and(blocks) && !after.is_some_and(blocks)
}

fn luhn_ok(digits: &[u8]) -> bool {
    let mut sum = 0u32;
    for (i, d) in digits.iter().rev().enumerate() {
        let mut v = u32::from(*d);
        if i % 2 == 1 {
            v *= 2;
            if v > 9 {
                v -= 9;
            }
        }
        sum += v;
    }
    sum % 10 == 0
}

fn extra_check(kind: PiiKind, matched: &str) -> bool {
    match kind {
        PiiKind::Card => {
            let digits: Vec<u8> = matched
                .bytes()
                .filter(u8::is_ascii_digit)
                .map(|b| b - b'0')
                .collect();
            (13..=19).contains(&digits.len()) && luhn_ok(&digits)
        }
        _ => true,
    }
}

#[derive(Clone)]
struct Span {
    start: usize,
    end: usize,
    label: String,
    priority: usize,
    kind: Option<PiiKind>,
}

/// 겹치는 구간은 우선순위가 높은(숫자가 작은) 쪽을 남깁니다.
fn resolve(mut spans: Vec<Span>) -> Vec<Span> {
    spans.sort_by_key(|s| (s.priority, s.start));
    let mut accepted: Vec<Span> = Vec::new();
    for s in spans {
        if accepted
            .iter()
            .all(|a| s.end <= a.start || s.start >= a.end)
        {
            accepted.push(s);
        }
    }
    accepted.sort_by_key(|s| s.start);
    accepted
}

fn pii_spans(text: &str) -> Vec<Span> {
    let mut spans = Vec::new();
    for (priority, kind) in PiiKind::ALL.into_iter().enumerate() {
        for m in regex_for(kind).find_iter(text) {
            if boundary_ok(kind, text, m.start(), m.end()) && extra_check(kind, m.as_str()) {
                spans.push(Span {
                    start: m.start(),
                    end: m.end(),
                    label: kind.label().to_owned(),
                    priority: priority + 1,
                    kind: Some(kind),
                });
            }
        }
    }
    resolve(spans)
}

/// 텍스트에서 개인정보 후보를 찾습니다.
pub fn scan(text: &str) -> Vec<PiiMatch> {
    pii_spans(text)
        .into_iter()
        .map(|s| {
            let head = &text[..s.start];
            let body = &text[s.start..s.end];
            let start_char = head.chars().count();
            let start_utf16 = head.encode_utf16().count();
            PiiMatch {
                kind: s.kind.expect("pii span always has a kind"),
                start: s.start,
                end: s.end,
                start_char,
                end_char: start_char + body.chars().count(),
                start_utf16,
                end_utf16: start_utf16 + body.encode_utf16().count(),
                text: body.to_owned(),
            }
        })
        .collect()
}

/// 플레이스홀더 ↔ 원문 대응.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MaskToken {
    pub placeholder: String,
    pub original: String,
    pub label: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Masked {
    pub text: String,
    pub tokens: Vec<MaskToken>,
}

/// 개인정보를 `{{LABEL_n}}`로 바꿉니다.
///
/// `known`은 `(라벨, 값)` 목록으로, 프로필에 이미 있는 이름 등을 확실히 가릴 때 씁니다.
/// 같은 원문은 같은 플레이스홀더를 받습니다. 두 글자 미만 값은 오탐을 막기 위해 무시합니다.
pub fn mask(text: &str, known: &[(String, String)]) -> Masked {
    let mut spans: Vec<Span> = Vec::new();

    let mut known_sorted: Vec<&(String, String)> = known
        .iter()
        .filter(|(_, v)| v.chars().count() >= 2)
        .collect();
    known_sorted.sort_by_key(|(_, v)| std::cmp::Reverse(v.len()));
    for (label, value) in known_sorted {
        for (start, matched) in text.match_indices(value.as_str()) {
            spans.push(Span {
                start,
                end: start + matched.len(),
                label: sanitize_label(label),
                priority: 0,
                kind: None,
            });
        }
    }
    spans.extend(pii_spans(text));
    let spans = resolve(spans);

    let mut out = String::with_capacity(text.len());
    let mut tokens: Vec<MaskToken> = Vec::new();
    let mut cursor = 0;
    for s in spans {
        out.push_str(&text[cursor..s.start]);
        let original = &text[s.start..s.end];
        let placeholder = match tokens
            .iter()
            .find(|t| t.label == s.label && t.original == original)
        {
            Some(existing) => existing.placeholder.clone(),
            None => {
                let n = tokens.iter().filter(|t| t.label == s.label).count() + 1;
                let placeholder = format!("{{{{{}_{}}}}}", s.label, n);
                tokens.push(MaskToken {
                    placeholder: placeholder.clone(),
                    original: original.to_owned(),
                    label: s.label.clone(),
                });
                placeholder
            }
        };
        out.push_str(&placeholder);
        cursor = s.end;
    }
    out.push_str(&text[cursor..]);
    Masked { text: out, tokens }
}

fn sanitize_label(label: &str) -> String {
    let cleaned: String = label
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() {
                c.to_ascii_uppercase()
            } else {
                '_'
            }
        })
        .collect();
    if cleaned.is_empty() {
        "ENTITY".to_owned()
    } else {
        cleaned
    }
}

static PLACEHOLDER: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\{\{\s*([A-Z0-9_]+_[0-9]+)\s*\}\}").unwrap());

/// 플레이스홀더를 원문으로 되돌립니다. LLM이 `{{ PHONE_1 }}`처럼 공백을 넣어도 복원합니다.
/// 대응표에 없는 플레이스홀더는 그대로 둡니다.
pub fn unmask(text: &str, tokens: &[MaskToken]) -> String {
    PLACEHOLDER
        .replace_all(text, |caps: &regex::Captures<'_>| {
            let key = format!("{{{{{}}}}}", &caps[1]);
            tokens
                .iter()
                .find(|t| t.placeholder == key)
                .map_or_else(|| caps[0].to_owned(), |t| t.original.clone())
        })
        .into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn luhn_known_values() {
        let to_digits = |s: &str| s.bytes().map(|b| b - b'0').collect::<Vec<_>>();
        assert!(luhn_ok(&to_digits("4111111111111111")));
        assert!(!luhn_ok(&to_digits("4111111111111112")));
    }

    #[test]
    fn rrn_beats_card_on_overlap() {
        let found = scan("번호 900101-1234567");
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].kind, PiiKind::Rrn);
    }

    #[test]
    fn rejects_digits_inside_longer_runs() {
        assert!(scan("1010-1234-5678").is_empty());
    }

    #[test]
    fn mask_then_unmask_roundtrip() {
        let text = "저는 김지원입니다. 010-1234-5678 / jiwon@example.com";
        let masked = mask(text, &[("name".into(), "김지원".into())]);
        assert_eq!(
            masked.text,
            "저는 {{NAME_1}}입니다. {{PHONE_1}} / {{EMAIL_1}}"
        );
        assert_eq!(unmask(&masked.text, &masked.tokens), text);
    }

    #[test]
    fn unmask_tolerates_spaces_and_unknown_tokens() {
        let tokens = vec![MaskToken {
            placeholder: "{{PHONE_1}}".into(),
            original: "010-1111-2222".into(),
            label: "PHONE".into(),
        }];
        assert_eq!(
            unmask("연락 {{ PHONE_1 }} / {{EMAIL_9}}", &tokens),
            "연락 010-1111-2222 / {{EMAIL_9}}"
        );
    }
}
