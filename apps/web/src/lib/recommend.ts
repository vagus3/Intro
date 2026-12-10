import { api, ApiError } from "./api";
import { parseRecommendation, type Recommendation, type RecommendBody } from "./vault-match";

export type RecommendReason = "unavailable" | "login" | "busy" | "invalid" | "failed";

/** 추천 요청이 실패한 이유. 화면은 reason으로 문구를 고른다. */
export class RecommendError extends Error {
  reason: RecommendReason;
  detail: string;
  constructor(reason: RecommendReason, detail = "") {
    super(reason);
    this.reason = reason;
    this.detail = detail;
  }
}

function reasonOf(error: unknown): RecommendError {
  if (!(error instanceof ApiError)) return new RecommendError("unavailable");
  if (error.status === 401 || error.status === 403) return new RecommendError("login");
  if (error.status === 429) return new RecommendError("busy");
  if (error.status === 400) return new RecommendError("invalid", error.detail);
  if (error.status === 502) return new RecommendError("failed");
  return new RecommendError("unavailable");
}

/** 서버에 추천을 요청한다. ids는 보낸 카드 ref 목록이다(응답을 이 목록으로 거른다). */
export async function requestRecommendation(body: RecommendBody, ids: Set<string>): Promise<Recommendation> {
  try {
    const raw = await api<unknown>("/ai/recommend", { method: "POST", body: JSON.stringify(body) });
    return parseRecommendation(raw, ids);
  } catch (error) {
    if (error instanceof RecommendError) throw error;
    throw reasonOf(error);
  }
}
