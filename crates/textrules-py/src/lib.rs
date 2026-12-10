//! Python 바인딩. `import intro_textrules`
//!
//! ```python
//! import intro_textrules as tr
//! tr.count("가나\n다라", newline="crlf")      # {'chars_with_spaces': 6, ...}
//! tr.check_limit("...", 700, basis="with_spaces")
//! masked, tokens = tr.mask_pii("010-1234-5678", known=[("NAME", "김지원")])
//! ```

use pyo3::prelude::*;
use textrules_core as tr;

#[derive(IntoPyObject)]
struct PyCounts {
    chars_with_spaces: usize,
    chars_without_spaces: usize,
    bytes: usize,
    lines: usize,
    unencodable: usize,
    words: usize,
}

impl From<tr::Counts> for PyCounts {
    fn from(c: tr::Counts) -> Self {
        Self {
            chars_with_spaces: c.chars_with_spaces,
            chars_without_spaces: c.chars_without_spaces,
            bytes: c.bytes,
            lines: c.lines,
            unencodable: c.unencodable,
            words: c.words,
        }
    }
}

#[derive(IntoPyObject)]
struct PyLimitStatus {
    used: usize,
    max: usize,
    remaining: i64,
    over: bool,
    under: bool,
    ratio: f64,
}

#[derive(IntoPyObject)]
struct PyPiiMatch {
    kind: &'static str,
    text: String,
    start: usize,
    end: usize,
}

#[derive(IntoPyObject)]
struct PyMaskToken {
    placeholder: String,
    original: String,
    label: String,
}

fn kind_name(kind: tr::PiiKind) -> &'static str {
    match kind {
        tr::PiiKind::Email => "email",
        tr::PiiKind::Rrn => "rrn",
        tr::PiiKind::DriverLicense => "driver_license",
        tr::PiiKind::Card => "card",
        tr::PiiKind::Phone => "phone",
        tr::PiiKind::Passport => "passport",
    }
}

fn parse_rule(
    unit: &str,
    newline: &str,
    encoding: &str,
    normalize: bool,
) -> PyResult<tr::CountRule> {
    use pyo3::exceptions::PyValueError;
    let unit = match unit {
        "grapheme" => tr::Unit::Grapheme,
        "code_point" => tr::Unit::CodePoint,
        "utf16" => tr::Unit::Utf16,
        other => return Err(PyValueError::new_err(format!("unknown unit: {other}"))),
    };
    let newline = match newline {
        "lf" => tr::NewlineMode::Lf,
        "crlf" => tr::NewlineMode::Crlf,
        other => return Err(PyValueError::new_err(format!("unknown newline: {other}"))),
    };
    let encoding = match encoding {
        "utf8" => tr::ByteEncoding::Utf8,
        "cp949" => tr::ByteEncoding::Cp949,
        "shift_jis" => tr::ByteEncoding::ShiftJis,
        other => return Err(PyValueError::new_err(format!("unknown encoding: {other}"))),
    };
    Ok(tr::CountRule {
        unit,
        newline,
        encoding,
        normalize,
    })
}

#[pyo3::pymodule]
mod intro_textrules {
    use super::*;
    use pyo3::exceptions::PyValueError;

    #[pymodule_init]
    fn init(m: &Bound<'_, PyModule>) -> PyResult<()> {
        m.add("__version__", env!("CARGO_PKG_VERSION"))?;
        m.add("IMPLEMENTATION", "rust")?;
        Ok(())
    }

    /// 계산 전 정규화(줄바꿈 통일, NFC, 보이지 않는 문자 제거).
    #[pyfunction]
    fn normalize(text: &str) -> String {
        tr::normalize(text)
    }

    /// 규칙에 맞춰 글자수·바이트를 계산합니다.
    #[pyfunction]
    #[pyo3(signature = (text, *, unit = "grapheme", newline = "lf", encoding = "utf8", normalize = true))]
    fn count(
        text: &str,
        unit: &str,
        newline: &str,
        encoding: &str,
        normalize: bool,
    ) -> PyResult<PyCounts> {
        let rule = parse_rule(unit, newline, encoding, normalize)?;
        Ok(tr::count(text, &rule).into())
    }

    /// 분량 제한 대비 상태. basis: "with_spaces" | "without_spaces" | "bytes" | "words"
    #[pyfunction]
    #[pyo3(signature = (text, max, *, basis = "with_spaces", min = None, unit = "grapheme", newline = "lf", encoding = "utf8", normalize = true))]
    #[allow(clippy::too_many_arguments)]
    fn check_limit(
        text: &str,
        max: usize,
        basis: &str,
        min: Option<usize>,
        unit: &str,
        newline: &str,
        encoding: &str,
        normalize: bool,
    ) -> PyResult<PyLimitStatus> {
        let rule = parse_rule(unit, newline, encoding, normalize)?;
        let basis = match basis {
            "with_spaces" => tr::LimitBasis::WithSpaces,
            "without_spaces" => tr::LimitBasis::WithoutSpaces,
            "bytes" => tr::LimitBasis::Bytes,
            "words" => tr::LimitBasis::Words,
            other => return Err(PyValueError::new_err(format!("unknown basis: {other}"))),
        };
        let s = tr::evaluate(&tr::count(text, &rule), &tr::Limit { max, min, basis });
        Ok(PyLimitStatus {
            used: s.used,
            max: s.max,
            remaining: s.remaining,
            over: s.over,
            under: s.under,
            ratio: s.ratio,
        })
    }

    /// 개인정보 후보 탐지. start/end는 Python 문자열 인덱스(코드 포인트)입니다.
    #[pyfunction]
    fn scan_pii(text: &str) -> Vec<PyPiiMatch> {
        tr::scan(text)
            .into_iter()
            .map(|m| PyPiiMatch {
                kind: kind_name(m.kind),
                text: m.text,
                start: m.start_char,
                end: m.end_char,
            })
            .collect()
    }

    /// 개인정보를 `{{LABEL_n}}`로 치환. known: [(라벨, 값), ...]
    #[pyfunction]
    #[pyo3(signature = (text, known = None))]
    fn mask_pii(text: &str, known: Option<Vec<(String, String)>>) -> (String, Vec<PyMaskToken>) {
        let masked = tr::mask(text, &known.unwrap_or_default());
        let tokens = masked
            .tokens
            .into_iter()
            .map(|t| PyMaskToken {
                placeholder: t.placeholder,
                original: t.original,
                label: t.label,
            })
            .collect();
        (masked.text, tokens)
    }

    /// 플레이스홀더를 원문으로 복원. tokens: mask_pii가 돌려준 목록(dict의 리스트)
    #[pyfunction]
    fn unmask(
        text: &str,
        tokens: Vec<std::collections::HashMap<String, String>>,
    ) -> PyResult<String> {
        let tokens = tokens
            .into_iter()
            .map(|mut t| {
                let mut take = |k: &str| {
                    t.remove(k)
                        .ok_or_else(|| PyValueError::new_err(format!("token missing `{k}`")))
                };
                Ok(tr::MaskToken {
                    placeholder: take("placeholder")?,
                    original: take("original")?,
                    label: take("label")?,
                })
            })
            .collect::<PyResult<Vec<_>>>()?;
        Ok(tr::unmask(text, &tokens))
    }
}
