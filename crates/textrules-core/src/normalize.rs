//! 글자수 계산·저장 전에 적용하는 정규화.

use unicode_normalization::UnicodeNormalization;

/// 줄바꿈을 `\n` 하나로 통일합니다. (`\r\n`, 단독 `\r` → `\n`)
///
/// 브라우저 textarea는 폼 제출 시 줄바꿈을 `\r\n`으로 보내고, 붙여넣기한 텍스트는
/// `\r\n`/`\r`이 섞여 있을 수 있습니다. 줄바꿈을 몇 글자로 셀지는 [`crate::NewlineMode`]가
/// 결정하므로, 여기서는 표현만 통일합니다.
pub fn unify_newlines(text: &str) -> String {
    if !text.contains('\r') {
        return text.to_owned();
    }
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\r' {
            if chars.peek() == Some(&'\n') {
                chars.next();
            }
            out.push('\n');
        } else {
            out.push(c);
        }
    }
    out
}

/// 비교·계산용 정규화.
///
/// 1. 줄바꿈 통일 ([`unify_newlines`])
/// 2. 보이지 않는 문자 제거: ZWSP(U+200B), BOM(U+FEFF), WORD JOINER(U+2060)
/// 3. NBSP(U+00A0) → 일반 공백 — 웹에서 복사한 텍스트에 자주 섞여 들어옴
/// 4. NFC 합성 — macOS 등에서 들어온 NFD 자모(ᄒ+ᅡ+ᆫ)를 완성형(한)으로 합침
///
/// 이모지 결합에 쓰이는 ZWJ(U+200D)는 의미가 있으므로 지우지 않습니다.
pub fn normalize(text: &str) -> String {
    let unified = unify_newlines(text);
    let cleaned: String = unified
        .chars()
        .filter(|c| !matches!(c, '\u{200B}' | '\u{FEFF}' | '\u{2060}'))
        .map(|c| if c == '\u{00A0}' { ' ' } else { c })
        .collect();
    cleaned.nfc().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unifies_all_newline_styles() {
        assert_eq!(unify_newlines("a\r\nb\rc\nd"), "a\nb\nc\nd");
        assert_eq!(unify_newlines("no newline"), "no newline");
    }

    #[test]
    fn composes_nfd_hangul() {
        let nfd = "\u{1112}\u{1161}\u{11AB}"; // ᄒ ᅡ ᆫ
        assert_eq!(normalize(nfd), "한");
    }

    #[test]
    fn removes_invisible_and_nbsp() {
        assert_eq!(normalize("가\u{200B}나\u{00A0}다\u{FEFF}"), "가나 다");
    }

    #[test]
    fn keeps_zwj_emoji_sequences() {
        let family = "👨\u{200D}👩\u{200D}👧";
        assert_eq!(normalize(family), family);
    }
}
