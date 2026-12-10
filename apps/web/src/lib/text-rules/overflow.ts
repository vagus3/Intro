/**
 * 에디터 표시용: 제한을 넘기기 시작하는 위치(UTF-16 인덱스)를 찾는다.
 * 원문을 grapheme 단위로 훑으며 규칙대로 누적한다. 정규화로 길이가 바뀌는 드문 입력에서는
 * 몇 글자 어긋날 수 있으므로 화면 힌트로만 쓰고, 판정은 count()/서버 검증을 따른다.
 */
import { isWhitespace, type CountRule, type Limit } from "./count";

const utf8 = new TextEncoder();
let segmenter: Intl.Segmenter | null = null;

function legacyBytes(g: string, encoding: "cp949" | "shift_jis"): number {
  let n = 0;
  for (const ch of g) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp < 0x80) n += 1;
    else if (cp > 0xffff) n += String(cp).length + 3;
    else if (encoding === "shift_jis" && cp >= 0xff61 && cp <= 0xff9f) n += 1;
    else n += 2;
  }
  return n;
}

export function overflowIndex(text: string, rule: CountRule, limit: Limit): number | null {
  segmenter ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const basis = limit.basis ?? "with_spaces";
  if (basis === "words") {
    // 제한 단어 수를 넘는 첫 단어의 시작 위치
    let words = 0;
    for (const match of text.matchAll(/[^\s\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/gu)) {
      words += 1;
      if (words > limit.max) return match.index ?? null;
    }
    return null;
  }
  const encoding = rule.encoding ?? "utf8";
  let used = 0;
  for (const { segment, index } of segmenter.segment(text)) {
    const isNewline = segment === "\n" || segment === "\r\n" || segment === "\r";
    const extra = isNewline && rule.newline === "crlf" ? 1 : 0;
    if (basis === "with_spaces") {
      used += 1 + extra;
    } else if (basis === "without_spaces") {
      const ws = [...segment].every((ch) => isWhitespace(ch.codePointAt(0) ?? 0));
      used += ws ? 0 : 1;
    } else {
      const g = isNewline ? "\n" : segment;
      used += (encoding === "utf8" ? utf8.encode(g).length : legacyBytes(g, encoding)) + extra;
    }
    if (used > limit.max) return index;
  }
  return null;
}
