/**
 * 답변 AI 피드백 클라이언트. POST /api/v1/ai/feedback
 * 답변을 한 번에 하나만 보낸다. 서버는 답변과 피드백을 저장하지 않는다(감사 기록에는 글자 수만).
 */
import { api, ApiError } from "./api";
import type { LimitBasis } from "./text-rules/count.ts";
import type { Posting, Question } from "./mock-data";

export type FeedbackImprovement = { issue: string; suggestion: string; quote: string | null };
export type AnswerFeedback = { summary: string; strengths: string[]; improvements: FeedbackImprovement[]; provider: string };
export type FeedbackFailure = "login" | "busy" | "unavailable" | "failed";
export class FeedbackError extends Error {
  reason: FeedbackFailure;
  constructor(reason: FeedbackFailure, detail = "") {
    super(detail || reason);
    this.reason = reason;
  }
}

export type FeedbackRequest = {
  company: string;
  role: string;
  question: string;
  limit: { max: number; basis: LimitBasis; newline: "lf" | "crlf"; encoding: "utf8" | "cp949" | "shift_jis" };
  keywords: string[];
  answer: string;
  name?: string;
  lang: "ko" | "en";
};

export function feedbackRequest(posting: Posting, question: Question, answer: string, o: { name?: string; lang: "ko" | "en" }): FeedbackRequest {
  const name = o.name?.trim();
  return {
    company: posting.company,
    role: posting.role,
    question: question.prompt,
    limit: {
      max: question.limit.max,
      basis: question.limit.basis,
      newline: question.rule.newline ?? "lf",
      encoding: question.rule.encoding ?? "utf8",
    },
    keywords: posting.keywords.map((k) => k.label).slice(0, 15),
    answer,
    ...(name ? { name } : {}),
    lang: o.lang,
  };
}

export async function requestFeedback(body: FeedbackRequest): Promise<AnswerFeedback> {
  try {
    return await api<AnswerFeedback>("/ai/feedback", { method: "POST", body: JSON.stringify(body) });
  } catch (error) {
    // 배포 환경에 API가 없으면 HTML 오류 페이지가 와서 ApiError가 아니다.
    if (!(error instanceof ApiError)) throw new FeedbackError("unavailable");
    if (error.status === 401 || error.status === 403) throw new FeedbackError("login");
    if (error.status === 429) throw new FeedbackError("busy");
    if (error.status === 400) throw new FeedbackError("failed", error.detail);
    if (error.status === 502) throw new FeedbackError("failed");
    throw new FeedbackError("unavailable");
  }
}
