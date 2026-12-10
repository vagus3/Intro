import type { Posting } from "./mock-data.ts";

// 작성실에서 고친 지원서 문항 답변. 이 브라우저에만 둔다(서버에 보내지 않는다).
export const answersStorageKey = "intro.answers.v1";
export type AnswerDrafts = Record<string, string>; // key = `${postingId}/${questionId}`

export const answerKey = (postingId: string, questionId: string) => `${postingId}/${questionId}`;

export function parseAnswerDrafts(raw: string | null): AnswerDrafts {
  if (!raw) return {};
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return {};
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return {};
  const drafts: AnswerDrafts = {};
  for (const [key, value] of Object.entries(data)) if (typeof value === "string") drafts[key] = value;
  return drafts;
}

export function withAnswer(drafts: AnswerDrafts, postingId: string, questionId: string, body: string): AnswerDrafts {
  return { ...drafts, [answerKey(postingId, questionId)]: body };
}

/** 문항 id → 답변. 저장한 답이 있으면 그것을, 없으면 목데이터의 답을 쓴다. 빈 문자열 저장값도 빈 답으로 유지한다. */
export function postingBodies(drafts: AnswerDrafts, posting: Pick<Posting, "id" | "questions">): Record<string, string> {
  return Object.fromEntries(posting.questions.map((q) => [q.id, drafts[answerKey(posting.id, q.id)] ?? q.body]));
}
