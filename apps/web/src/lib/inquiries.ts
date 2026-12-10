// 고객센터 문의 서버 호출. 실패 이유는 화면이 고를 수 있게 네 가지로 나눈다.
import { api, ApiError } from "./api";
import type { Lang } from "./help-faq";
import type { InquiryCategory } from "./help-mail";

export type Inquiry = {
  id: string;
  category: string;
  subject: string;
  body: string;
  lang: Lang;
  status: "open" | "answered";
  answer: string;
  created_at: string;
  answered_at: string | null;
};

export type InquiryReason = "login" | "busy" | "invalid" | "unavailable";

export class InquiryError extends Error {
  reason: InquiryReason;

  constructor(reason: InquiryReason) {
    super(reason);
    this.name = "InquiryError";
    this.reason = reason;
  }
}

function classify(error: unknown): InquiryError {
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403) return new InquiryError("login");
    if (error.status === 429) return new InquiryError("busy");
    if (error.status === 400 || error.status === 422) return new InquiryError("invalid");
  }
  return new InquiryError("unavailable");
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    return await api<T>(path, init);
  } catch (error) {
    throw classify(error);
  }
}

export function createInquiry(input: {
  category: InquiryCategory;
  subject: string;
  body: string;
  lang: Lang;
}): Promise<Inquiry> {
  return call<Inquiry>("/support/inquiries", { method: "POST", body: JSON.stringify(input) });
}

export function listInquiries(): Promise<Inquiry[]> {
  return call<Inquiry[]>("/support/inquiries");
}

export function deleteInquiry(id: string): Promise<void> {
  return call<void>(`/support/inquiries/${encodeURIComponent(id)}`, { method: "DELETE" });
}
