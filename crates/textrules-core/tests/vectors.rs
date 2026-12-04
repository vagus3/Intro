//! fixtures/textrules-vectors.json 공용 벡터 테스트.
//! Python·TS 폴백도 같은 파일로 테스트하므로, 세 구현의 결과가 어긋나면 CI에서 바로 드러납니다.

use serde_json::Value;
use textrules_core::{CountRule, PiiKind, count, mask, scan, unmask};

const VECTORS: &str = include_str!("../../../fixtures/textrules-vectors.json");

fn vectors() -> Value {
    serde_json::from_str(VECTORS).expect("vectors json is valid")
}

fn skipped(case: &Value) -> bool {
    case.get("skip")
        .and_then(Value::as_array)
        .is_some_and(|s| s.iter().any(|v| v == "rust"))
}

#[test]
fn count_vectors() {
    let v = vectors();
    for case in v["count"].as_array().unwrap() {
        if skipped(case) {
            continue;
        }
        let name = case["name"].as_str().unwrap();
        let text = case["text"].as_str().unwrap();
        let rule: CountRule = serde_json::from_value(case["rule"].clone())
            .unwrap_or_else(|e| panic!("{name}: bad rule: {e}"));
        let got = serde_json::to_value(count(text, &rule)).unwrap();
        for (field, want) in case["expect"].as_object().unwrap() {
            assert_eq!(
                &got[field], want,
                "case `{name}` field `{field}` (got {got})"
            );
        }
    }
}

#[test]
fn pii_scan_vectors() {
    let v = vectors();
    for case in v["pii_scan"].as_array().unwrap() {
        if skipped(case) {
            continue;
        }
        let name = case["name"].as_str().unwrap();
        let got = scan(case["text"].as_str().unwrap());
        let want = case["expect"].as_array().unwrap();
        assert_eq!(got.len(), want.len(), "case `{name}`: {got:?}");
        for (g, w) in got.iter().zip(want) {
            let kind: PiiKind = serde_json::from_value(w["kind"].clone()).unwrap();
            assert_eq!(g.kind, kind, "case `{name}` kind");
            assert_eq!(g.text, w["text"].as_str().unwrap(), "case `{name}` text");
            assert_eq!(
                g.start_char as u64,
                w["start_char"].as_u64().unwrap(),
                "case `{name}` start"
            );
            assert_eq!(
                g.end_char as u64,
                w["end_char"].as_u64().unwrap(),
                "case `{name}` end"
            );
        }
    }
}

#[test]
fn pii_mask_vectors() {
    let v = vectors();
    for case in v["pii_mask"].as_array().unwrap() {
        if skipped(case) {
            continue;
        }
        let name = case["name"].as_str().unwrap();
        let text = case["text"].as_str().unwrap();
        let known: Vec<(String, String)> = serde_json::from_value(case["known"].clone()).unwrap();
        let masked = mask(text, &known);
        assert_eq!(
            masked.text,
            case["expect_text"].as_str().unwrap(),
            "case `{name}`"
        );
        assert_eq!(
            masked.tokens.len() as u64,
            case["expect_tokens"].as_u64().unwrap(),
            "case `{name}` tokens"
        );
        assert_eq!(
            unmask(&masked.text, &masked.tokens),
            text,
            "case `{name}` roundtrip"
        );
    }
}
