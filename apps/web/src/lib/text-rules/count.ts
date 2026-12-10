/**
 * 텍스트 규칙 엔진 — 브라우저용 TS 폴백.
 *
 * 기준 구현은 Rust(crates/textrules-core)이며, 서버(PyO3)와 브라우저(WASM)가 같은 코드를 씁니다.
 * WASM을 빌드하기 전이나 SSR에서는 이 파일이 동작하고, 결과는 fixtures/textrules-vectors.json으로
 * Rust와 같은지 검증합니다(`npm test`).
 *
 * 한계: CP949/Shift_JIS 바이트는 인코딩 표 없이 계산하므로 일부 문자(한자·기호 등)는 근사치입니다.
 * 이때 `approximate: true`를 돌려주며, 정확한 값은 WASM 엔진이나 서버 검증으로 확인합니다.
 */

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
  /** 단어 수: 공백류로 나뉜 덩어리 수(영어 양식의 "500 words" 제한용) */
  words: number;
  /** 레거시 인코딩 바이트가 근사치인지 여부(TS 폴백 전용) */
  approximate: boolean;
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

// 유니코드 White_Space 속성과 같은 집합(Rust textrules_core::is_whitespace와 동일)
const WHITESPACE = new Set<number>([
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0x85, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004,
  0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000,
]);

export function isWhitespace(codePoint: number): boolean {
  return WHITESPACE.has(codePoint);
}

export function unifyNewlines(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

/** 줄바꿈 통일 → 보이지 않는 문자 제거 → NBSP를 공백으로 → NFC */
export function normalize(text: string): string {
  return unifyNewlines(text)
    .replace(/[\u200B\uFEFF\u2060]/g, "")
    .replace(/\u00A0/g, " ")
    .normalize("NFC");
}

let segmenter: Intl.Segmenter | null = null;

function graphemeCount(s: string): number {
  segmenter ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
  let n = 0;
  for (const _ of segmenter.segment(s)) n += 1;
  return n;
}

function codePointCount(s: string): number {
  let n = 0;
  for (const _ of s) n += 1;
  return n;
}

function unitLength(s: string, unit: Unit): number {
  if (unit === "grapheme") return graphemeCount(s);
  if (unit === "code_point") return codePointCount(s);
  return s.length; // UTF-16 코드 유닛 = JS length
}

/** "&#NNNN;" — 레거시 인코딩 폼이 표현할 수 없는 문자를 보내는 형태 */
function ncrLength(codePoint: number): number {
  return String(codePoint).length + 3;
}

const isHangulSyllable = (cp: number) => cp >= 0xac00 && cp <= 0xd7a3;
const isCompatJamo = (cp: number) => cp >= 0x3131 && cp <= 0x318e;
const isHalfwidthKatakana = (cp: number) => cp >= 0xff61 && cp <= 0xff9f;

function legacyLength(text: string, encoding: "cp949" | "shift_jis") {
  let bytes = 0;
  let unencodable = 0;
  let approximate = false;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp < 0x80) {
      bytes += 1;
    } else if (cp > 0xffff) {
      // 두 인코딩 모두 BMP 밖 문자(이모지 등)는 표현할 수 없음 → 정확
      unencodable += 1;
      bytes += ncrLength(cp);
    } else if (encoding === "cp949") {
      bytes += 2;
      if (!isHangulSyllable(cp) && !isCompatJamo(cp)) approximate = true;
    } else if (isHalfwidthKatakana(cp)) {
      bytes += 1;
    } else if (isHangulSyllable(cp)) {
      // JIS X 0208에는 한글 음절이 없음 → 정확
      unencodable += 1;
      bytes += ncrLength(cp);
    } else {
      bytes += 2;
      approximate = true;
    }
  }
  return { bytes, unencodable, approximate };
}

const utf8 = new TextEncoder();

export function count(text: string, rule: CountRule = {}): Counts {
  const unit = rule.unit ?? "grapheme";
  const t = rule.normalize === false ? unifyNewlines(text) : normalize(text);
  let newlines = 0;
  for (let i = 0; i < t.length; i += 1) if (t.charCodeAt(i) === 0x0a) newlines += 1;
  const extra = rule.newline === "crlf" ? newlines : 0;

  let without = "";
  let words = 0;
  let inWord = false;
  for (const ch of t) {
    const space = isWhitespace(ch.codePointAt(0) ?? 0);
    if (!space) without += ch;
    if (!space && !inWord) words += 1;
    inWord = !space;
  }

  const encoding = rule.encoding ?? "utf8";
  const legacy =
    encoding === "utf8"
      ? { bytes: utf8.encode(t).length, unencodable: 0, approximate: false }
      : legacyLength(t, encoding);

  return {
    chars_with_spaces: unitLength(t, unit) + extra,
    chars_without_spaces: unitLength(without, unit),
    bytes: legacy.bytes + extra,
    lines: t.length === 0 ? 0 : newlines + 1,
    unencodable: legacy.unencodable,
    approximate: legacy.approximate,
    words,
  };
}

export function evaluate(counts: Counts, limit: Limit): LimitStatus {
  const basis = limit.basis ?? "with_spaces";
  const used =
    basis === "with_spaces"
      ? counts.chars_with_spaces
      : basis === "without_spaces"
        ? counts.chars_without_spaces
        : basis === "words"
          ? counts.words
          : counts.bytes;
  return {
    used,
    max: limit.max,
    remaining: limit.max - used,
    over: used > limit.max,
    under: limit.min != null && used < limit.min,
    ratio: limit.max === 0 ? 0 : used / limit.max,
  };
}
