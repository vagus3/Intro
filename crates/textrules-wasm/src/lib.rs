//! WebAssembly 바인딩.
//!
//! 빌드: `wasm-pack build crates/textrules-wasm --target web --out-dir ../../apps/web/public/wasm/textrules`
//! (rustup target add wasm32-unknown-unknown 필요)
//!
//! 브라우저 에디터에서 서버(PyO3)와 **완전히 같은 규칙**으로 실시간 글자수를 보여주기 위한 모듈입니다.
//! 웹 앱은 이 모듈이 없으면 TS 폴백(apps/web/src/lib/text-rules)을 쓰고,
//! 두 구현은 fixtures/textrules-vectors.json으로 동일성을 검증합니다.

use serde::Serialize;
use textrules_core as tr;
use wasm_bindgen::prelude::*;

#[wasm_bindgen(typescript_custom_section)]
const TS_TYPES: &'static str = r#"
export type Unit = "grapheme" | "code_point" | "utf16";
export type NewlineMode = "lf" | "crlf";
export type ByteEncoding = "utf8" | "cp949" | "shift_jis";
export type LimitBasis = "with_spaces" | "without_spaces" | "bytes" | "words";

export interface CountRule {
  unit?: Unit;
  newline?: NewlineMode;
  encoding?: ByteEncoding;
  normalize?: boolean;
}

export interface Counts {
  chars_with_spaces: number;
  chars_without_spaces: number;
  bytes: number;
  lines: number;
  unencodable: number;
  words: number;
}

export interface Limit {
  max: number;
  min?: number | null;
  basis?: LimitBasis;
}

export interface LimitStatus {
  used: number;
  max: number;
  remaining: number;
  over: boolean;
  under: boolean;
  ratio: number;
}

export interface PiiMatch {
  kind: "email" | "rrn" | "driver_license" | "card" | "phone" | "passport";
  text: string;
  /** UTF-16 오프셋 — JS String.prototype.slice에 그대로 사용 */
  start: number;
  end: number;
}
"#;

fn to_js<T: Serialize>(value: &T) -> Result<JsValue, JsValue> {
    Ok(serde_wasm_bindgen::to_value(value)?)
}

fn rule_from(rule: JsValue) -> Result<tr::CountRule, JsValue> {
    if rule.is_undefined() || rule.is_null() {
        Ok(tr::CountRule::default())
    } else {
        Ok(serde_wasm_bindgen::from_value(rule)?)
    }
}

/// 계산 전 정규화.
#[wasm_bindgen]
pub fn normalize(text: &str) -> String {
    tr::normalize(text)
}

/// 규칙에 맞춰 글자수·바이트를 계산합니다.
#[wasm_bindgen(unchecked_return_type = "Counts")]
pub fn count(
    text: &str,
    #[wasm_bindgen(unchecked_param_type = "CountRule | undefined")] rule: JsValue,
) -> Result<JsValue, JsValue> {
    let rule = rule_from(rule)?;
    to_js(&tr::count(text, &rule))
}

/// 분량 제한 대비 상태.
#[wasm_bindgen(js_name = checkLimit, unchecked_return_type = "LimitStatus")]
pub fn check_limit(
    text: &str,
    #[wasm_bindgen(unchecked_param_type = "Limit")] limit: JsValue,
    #[wasm_bindgen(unchecked_param_type = "CountRule | undefined")] rule: JsValue,
) -> Result<JsValue, JsValue> {
    let rule = rule_from(rule)?;
    let limit: tr::Limit = serde_wasm_bindgen::from_value(limit)?;
    to_js(&tr::evaluate(&tr::count(text, &rule), &limit))
}

#[derive(Serialize)]
struct JsPiiMatch {
    kind: tr::PiiKind,
    text: String,
    start: usize,
    end: usize,
}

/// 개인정보 후보 탐지(붙여넣기 시 경고 표시용). 오프셋은 UTF-16 기준입니다.
#[wasm_bindgen(js_name = scanPii, unchecked_return_type = "PiiMatch[]")]
pub fn scan_pii(text: &str) -> Result<JsValue, JsValue> {
    let found: Vec<JsPiiMatch> = tr::scan(text)
        .into_iter()
        .map(|m| JsPiiMatch {
            kind: m.kind,
            text: m.text,
            start: m.start_utf16,
            end: m.end_utf16,
        })
        .collect();
    to_js(&found)
}
