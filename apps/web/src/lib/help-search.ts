// 고객센터 검색과 강조. 정규식 대신 문자열 비교만 써서, 검색어에 (, *가 있어도 안전합니다.
import type { FaqCategoryId, FaqEntry, Lang } from "./help-faq.ts";
import { pick } from "./help-faq.ts";

export type SearchCategory = FaqCategoryId | "all";
export type SearchResult = {
  results: FaqEntry[];
  counts: Record<SearchCategory, number>;
  tokens: string[];
};
export type Segment = { text: string; hit: boolean };

const MAX_TOKEN_CHARS = 40;
const MAX_TOKENS = 8;

export function normalizeForSearch(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/\s+/gu, "");
}

export function queryTokens(query: string): string[] {
  const parts = query
    .normalize("NFKC")
    .toLowerCase()
    .split(/\s+/u)
    .filter((part) => part.length > 0)
    .map((part) => [...part].slice(0, MAX_TOKEN_CHARS).join(""));
  return [...new Set(parts)].slice(0, MAX_TOKENS);
}

// 모든 토큰이 질문·키워드·답 중 하나 이상에 있어야 일치한다(AND). 점수는 토큰마다 질문 3 + 키워드 2 + 답 1.
export function searchFaq(
  entries: readonly FaqEntry[],
  query: string,
  category: SearchCategory,
  lang: Lang,
): SearchResult {
  const tokens = queryTokens(query);
  const counts: Record<SearchCategory, number> = {
    all: 0,
    start: 0,
    resume: 0,
    autofill: 0,
    japan: 0,
    ai: 0,
    library: 0,
    account: 0,
  };
  const matches: { entry: FaqEntry; index: number; score: number }[] = [];

  entries.forEach((entry, index) => {
    const question = normalizeForSearch(pick(entry.q, lang));
    const answer = normalizeForSearch(pick(entry.a, lang));
    const keywords = normalizeForSearch((entry.keywords ?? []).join(" "));
    let score = 0;
    let matched = true;
    for (const token of tokens) {
      const inQuestion = question.includes(token);
      const inKeywords = keywords.includes(token);
      const inAnswer = answer.includes(token);
      if (!inQuestion && !inKeywords && !inAnswer) {
        matched = false;
        break;
      }
      score += (inQuestion ? 3 : 0) + (inKeywords ? 2 : 0) + (inAnswer ? 1 : 0);
    }
    if (!matched) return;
    counts.all += 1;
    counts[entry.category] += 1;
    matches.push({ entry, index, score });
  });

  const results = matches
    .filter((match) => category === "all" || match.entry.category === category)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((match) => match.entry);

  return { results, counts, tokens };
}

// 원문에서 토큰과 맞는 구간을 찾아 조각으로 나눈다. 공백은 비교에서 건너뛴다.
export function highlightSegments(text: string, tokens: readonly string[]): Segment[] {
  // 압축 문자열의 각 코드 유닛이 원문의 [start, end) 구간에 대응한다.
  const compact: string[] = [];
  const origin: { start: number; end: number }[] = [];
  let offset = 0;
  for (const char of text) {
    const start = offset;
    const end = offset + char.length;
    offset = end;
    if (/\s/u.test(char)) continue;
    for (const unit of char.normalize("NFKC").toLowerCase()) {
      for (let i = 0; i < unit.length; i += 1) {
        compact.push(unit[i] ?? "");
        origin.push({ start, end });
      }
    }
  }
  const compactText = compact.join("");

  const ranges: { start: number; end: number }[] = [];
  for (const token of tokens) {
    if (token.length === 0) continue;
    let at = compactText.indexOf(token);
    while (at !== -1) {
      const first = origin[at];
      const last = origin[at + token.length - 1];
      if (first && last) ranges.push({ start: first.start, end: last.end });
      at = compactText.indexOf(token, at + token.length);
    }
  }

  ranges.sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }

  const segments: Segment[] = [];
  let cursor = 0;
  for (const range of merged) {
    if (range.start > cursor) segments.push({ text: text.slice(cursor, range.start), hit: false });
    segments.push({ text: text.slice(range.start, range.end), hit: true });
    cursor = range.end;
  }
  if (cursor < text.length || segments.length === 0) {
    segments.push({ text: text.slice(cursor), hit: false });
  }
  return segments;
}

// 해시 #faq-<id>에서 id를 읽는다. 목록에 없는 id는 null이다.
export function faqIdFromHash(hash: string, entries: readonly FaqEntry[]): string | null {
  const match = /^#faq-([a-z0-9-]+)$/.exec(hash);
  if (!match) return null;
  const id = match[1] ?? "";
  return entries.some((entry) => entry.id === id) ? id : null;
}
