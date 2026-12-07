// 고객센터 문의 초안과 메일 보내기. 서버 전송과 메일 보내기 모두 이 모듈의 규칙을 씁니다.
import type { Copy, FaqCategoryId, Lang } from "./help-faq.ts";
import { FAQ_CATEGORIES, pick } from "./help-faq.ts";

export const SUPPORT_EMAIL = "b01038674869@gmail.com";
export const SUBJECT_MAX = 100;
export const BODY_MIN = 10;
export const BODY_MAX = 3000;
export const MAILTO_MAX = 2000;

const MAIL_SUBJECT_MAX = 80;

export type InquiryCategory = FaqCategoryId | "other";
export const INQUIRY_CATEGORIES: readonly { id: InquiryCategory; label: Copy }[] = [
  ...FAQ_CATEGORIES,
  { id: "other", label: ["기타·제안", "Other & suggestions"] },
];

export type InquiryDraft = {
  category: InquiryCategory | "";
  subject: string;
  body: string;
};
export const EMPTY_DRAFT: InquiryDraft = { category: "", subject: "", body: "" };

export type DraftField = "category" | "subject" | "body";
export type DraftProblem = "required" | "short" | "long";

export function cleanDraft(draft: InquiryDraft): InquiryDraft {
  return {
    category: draft.category,
    subject: draft.subject.replace(/\s+/gu, " ").trim(),
    body: draft.body.replace(/\r\n?/g, "\n").trim(),
  };
}

function codePointLength(text: string): number {
  return [...text].length;
}

export function validateDraft(draft: InquiryDraft): Partial<Record<DraftField, DraftProblem>> {
  const clean = cleanDraft(draft);
  const problems: Partial<Record<DraftField, DraftProblem>> = {};
  if (!clean.category) problems.category = "required";
  if (!clean.subject) {
    problems.subject = "required";
  } else if (codePointLength(clean.subject) > SUBJECT_MAX) {
    problems.subject = "long";
  }
  if (!clean.body) {
    problems.body = "required";
  } else {
    const length = codePointLength(clean.body);
    if (length < BODY_MIN) problems.body = "short";
    else if (length > BODY_MAX) problems.body = "long";
  }
  return problems;
}

function categoryLabel(id: InquiryCategory | "", lang: Lang): string {
  if (!id) return "";
  const found = INQUIRY_CATEGORIES.find((item) => item.id === id);
  return found ? pick(found.label, lang) : "";
}

function clip(text: string, max: number): string {
  const chars = [...text];
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : text;
}

export function mailSubject(draft: InquiryDraft, lang: Lang): string {
  const clean = cleanDraft(draft);
  const head = lang === "en" ? "[intro inquiry]" : "[intro 문의]";
  const parts = [categoryLabel(clean.category, lang), clean.subject].filter((part) => part.length > 0);
  return parts.length > 0 ? `${head} ${parts.join(" · ")}` : head;
}

export function mailBody(draft: InquiryDraft, lang: Lang, note = ""): string {
  const clean = cleanDraft(draft);
  const label = categoryLabel(clean.category, lang);
  if (lang === "en") {
    return `${clean.body}${note}\n\n---\nCategory: ${label}\nWritten in the intro help center.`;
  }
  return `${clean.body}${note}\n\n---\n분류: ${label}\nintro 고객센터에서 작성한 메일이에요.`;
}

const TRUNCATED_NOTE: Copy = [
  "\n\n(내용이 길어 앞부분만 담았어요. intro 고객센터의 ‘제목·내용 복사’로 전체를 붙여 넣어 주세요.)",
  "\n\n(This message was too long for a mail link. Paste the full text with “Copy subject and message” in the intro help center.)",
];

function encodeMailPart(text: string): string {
  return encodeURIComponent(text.toWellFormed().replace(/\r?\n/g, "\r\n"));
}

export function buildMailto(
  draft: InquiryDraft,
  lang: Lang,
  max = MAILTO_MAX,
): { href: string; truncated: boolean } {
  const head = `mailto:${SUPPORT_EMAIL}?subject=${encodeMailPart(clip(mailSubject(draft, lang), MAIL_SUBJECT_MAX))}&body=`;
  const full = head + encodeMailPart(mailBody(draft, lang));
  if (full.length <= max) return { href: full, truncated: false };

  const note = pick(TRUNCATED_NOTE, lang);
  const chars = [...cleanDraft(draft).body];
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = head + encodeMailPart(mailBody({ ...draft, body: chars.slice(0, mid).join("") }, lang, note));
    if (candidate.length <= max) low = mid;
    else high = mid - 1;
  }
  const kept = chars.slice(0, low).join("");
  return {
    href: head + encodeMailPart(mailBody({ ...draft, body: kept }, lang, note)),
    truncated: true,
  };
}

// 자르지 않은 전체 내용. 메일 링크가 잘렸을 때 복사해 붙여 넣는 용도입니다.
export function copyText(draft: InquiryDraft, lang: Lang): string {
  return `${mailSubject(draft, lang)}\n\n${mailBody(draft, lang)}`;
}
