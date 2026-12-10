import type { LimitBasis, LimitStatus } from "./text-rules/count.ts";
import { count, evaluate } from "./text-rules/count.ts";
import type { Posting, Question } from "./mock-data.ts";
import { fullAddress, labels, type ProfileKey } from "./resume.ts";

// 공고별 "덜 쓴 부분" 점검. AI 없이 글자 수와 문자열 규칙으로만 본다.
export const SHORT_RATIO = 0.7;

export type Gap =
  | { kind: "empty" }
  | { kind: "over"; by: number }
  | { kind: "encoding"; chars: number }
  | { kind: "placeholder"; sample: string }
  | { kind: "short"; used: number; max: number; percent: number };

export type QuestionCheck = { question: Question; index: number; body: string; status: LimitStatus; gaps: Gap[] };
export type PostingCheck = { questions: QuestionCheck[]; open: number; blocking: number };

// 채우지 않은 표시: 템플릿 자리, 대괄호 근거 번호, 회사명 자리 등. 짧은 영문 단어(OOP, GOOD, XXL)는 잡지 않는다.
const PLACEHOLDERS: RegExp[] = [
  /\{\{[^{}\n]{1,40}\}\}/,
  /\[E\d+\]/,
  /○○|◯◯|〇〇|ㅇㅇ|△△|□□|××/,
  /(?<![A-Za-z0-9])(?:O{2,}|X{2,})(?![A-Za-z0-9])/,
  /(?<![A-Za-z])(?:TODO|TBD)(?![A-Za-z])/,
  /[(\[<（【［](?:회사명|기업명|회사 이름|직무명|부서명|이름)[)\]>）】］]/,
];

export function findPlaceholder(text: string): string | null {
  for (const pattern of PLACEHOLDERS) {
    const found = pattern.exec(text);
    if (found) return found[0];
  }
  return null;
}

/** 문항 하나 점검. 순서: 빈 답(이것만 낸다) → 초과 → 보낼 수 없는 글자 → 채우지 않은 표시 → 분량 부족 */
export function checkQuestion(question: Question, index: number, body: string): QuestionCheck {
  const counts = count(body, question.rule);
  const status = evaluate(counts, question.limit);
  if (body.trim() === "") return { question, index, body, status, gaps: [{ kind: "empty" }] };
  const gaps: Gap[] = [];
  if (status.over) gaps.push({ kind: "over", by: -status.remaining });
  if (counts.unencodable > 0) gaps.push({ kind: "encoding", chars: counts.unencodable });
  const placeholder = findPlaceholder(body);
  if (placeholder) gaps.push({ kind: "placeholder", sample: placeholder });
  if (!status.over && status.ratio < SHORT_RATIO) {
    gaps.push({ kind: "short", used: status.used, max: status.max, percent: Math.floor(status.ratio * 100) });
  }
  return { question, index, body, status, gaps };
}

/** bodies(저장한 답)가 있으면 q.body 대신 쓴다. ""도 그대로 빈 답이다. */
export function checkPosting(posting: Pick<Posting, "questions">, bodies?: Record<string, string>): PostingCheck {
  const questions = posting.questions.map((q, i) => checkQuestion(q, i, bodies?.[q.id] ?? q.body));
  return {
    questions,
    open: questions.filter((c) => c.gaps.length > 0).length,
    blocking: questions.filter((c) => c.gaps.some((g) => g.kind !== "short")).length,
  };
}

export function describeGap(gap: Gap, basis: LimitBasis | undefined, t: (ko: string, en: string) => string): string {
  const unitKo = basis === "bytes" ? "바이트" : basis === "words" ? " 단어" : "자";
  const unitEn = basis === "bytes" ? "bytes" : basis === "words" ? "words" : "chars";
  switch (gap.kind) {
    case "empty":
      return t("아직 비어 있어요", "Not started");
    case "over":
      return t(`${gap.by.toLocaleString("ko-KR")}${unitKo} 초과`, `${gap.by} ${unitEn} over the limit`);
    case "encoding":
      return t(`이 사이트에서 보낼 수 없는 글자 ${gap.chars}개`, `${gap.chars} characters this site can't accept`);
    case "placeholder":
      return t(`채우지 않은 표시가 남아 있어요: ${gap.sample}`, `Leftover placeholder: ${gap.sample}`);
    case "short":
      return t(
        `분량이 적어요 (${gap.used.toLocaleString("ko-KR")}/${gap.max.toLocaleString("ko-KR")}${unitKo}, ${gap.percent}%)`,
        `Short (${gap.used}/${gap.max} ${unitEn}, ${gap.percent}%)`,
      );
  }
}

// 지원서 공통으로 들어가는 기본 정보. 주소는 시·도·시군구·상세 주소 중 하나라도 있으면 채운 것으로 본다.
export const REQUIRED_PROFILE_KEYS = ["name", "email", "phone", "address"] as const;

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** 비어 있는 기본 정보 키 목록. 값이 없는 객체(아직 불러오지 않음)는 빈 목록이다. */
export function missingProfile(profile: object | null | undefined): string[] {
  if (!profile) return [];
  const values = profile as Record<string, unknown>;
  const missing: string[] = [];
  for (const key of ["name", "email", "phone"]) {
    if (key in values && text(values[key]).trim() === "") missing.push(key);
  }
  const address = fullAddress({ region: text(values.region), city: text(values.city), addressDetail: text(values.addressDetail) });
  if (address.trim() === "") missing.push("address");
  return missing;
}

/** 기본 정보 키의 라벨. 주소처럼 resume.ts 라벨에 없는 키는 "주소"다. */
export function profileLabel(key: string, english: boolean): string {
  const pair = (labels as Record<string, readonly [string, string]>)[key as ProfileKey] ?? ["주소", "Address"];
  return english ? pair[1] : pair[0];
}
