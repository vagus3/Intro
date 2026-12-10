"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";

import { useCopy, useDisplayPreference } from "@/components/display-preferences";
import { Dropdown } from "@/components/dropdown";
import { useSession } from "@/components/auth/use-session";
import type { Lang } from "@/lib/help-faq";
import { createInquiry, InquiryError, type Inquiry, type InquiryReason } from "@/lib/inquiries";
import {
  BODY_MAX,
  BODY_MIN,
  cleanDraft,
  EMPTY_DRAFT,
  INQUIRY_CATEGORIES,
  SUBJECT_MAX,
  validateDraft,
  type DraftField,
  type DraftProblem,
  type InquiryDraft,
} from "@/lib/help-mail";

import { MailFallback } from "./mail-fallback";

type Phase = { kind: "idle" } | { kind: "sending" } | { kind: "sent" } | { kind: "failed"; reason: InquiryReason };

const FIELD_ID: Record<DraftField, string> = {
  category: "inquiry-category",
  subject: "inquiry-subject",
  body: "inquiry-body",
};
const FIELD_ORDER: readonly DraftField[] = ["category", "subject", "body"];

type Props = {
  draft: InquiryDraft;
  onDraftChange: (next: InquiryDraft) => void;
  onCreated: (item: Inquiry) => void;
};

function codePoints(text: string) {
  return [...text].length;
}

export function InquiryForm({ draft, onDraftChange, onCreated }: Props) {
  const english = useDisplayPreference("english");
  const lang: Lang = english ? "en" : "ko";
  const t = useCopy();
  const session = useSession();
  const [attempted, setAttempted] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const id = useId();
  const hintId = id + "-hint";
  const bodyHintId = id + "-body-hint";
  const problems: Partial<Record<DraftField, DraftProblem>> = attempted ? validateDraft(draft) : {};

  const mode: "pending" | "server" | "mail" =
    session.status === "authenticated" ? "server" : session.status === "loading" ? "pending" : "mail";
  const email = session.status === "authenticated" ? session.user.email : "";
  const loginHref = "/auth/login?next=" + encodeURIComponent("/help#inquiry");

  function update(next: InquiryDraft) {
    onDraftChange(next);
    if (phase.kind === "sent") setPhase({ kind: "idle" });
  }

  function markInvalid() {
    setAttempted(true);
    const first = FIELD_ORDER.find((field) => validateDraft(draft)[field]);
    if (first) requestAnimationFrame(() => document.getElementById(FIELD_ID[first])?.focus());
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode !== "server") return;
    const found = validateDraft(draft);
    if (Object.keys(found).length > 0) {
      markInvalid();
      return;
    }
    const clean = cleanDraft(draft);
    if (!clean.category) return;
    setPhase({ kind: "sending" });
    try {
      const item = await createInquiry({ category: clean.category, subject: clean.subject, body: clean.body, lang });
      onCreated(item);
      onDraftChange(EMPTY_DRAFT);
      setAttempted(false);
      setPhase({ kind: "sent" });
    } catch (error) {
      setPhase({ kind: "failed", reason: error instanceof InquiryError ? error.reason : "unavailable" });
    }
  }

  const failure = phase.kind === "failed" ? phase.reason : null;

  return (
    <div className="inquiry-block">
      <p className="field-hint">
        {mode === "pending" && t("로그인 상태를 확인하고 있어요.", "Checking whether you're signed in.")}
        {mode === "server" &&
          t(
            `로그인한 계정(${email})으로 보내요. 답변은 아래 ‘내 문의’에서 볼 수 있어요.`,
            `Sent from your account (${email}). Replies appear under “My inquiries” below.`,
          )}
        {mode === "mail" &&
          session.status === "unavailable" &&
          t(
            "지금은 문의 서버에 연결할 수 없어 메일 앱으로 보내요. 답장은 보낸 메일 주소로 받아요.",
            "The help server is unreachable, so your mail app sends the message. We reply to that address.",
          )}
        {mode === "mail" &&
          session.status !== "unavailable" &&
          t(
            "로그인하지 않았으면 메일 앱으로 보내요. 답장은 보낸 메일 주소로 받아요.",
            "If you're not signed in, your mail app sends the message and we reply to that address.",
          )}
      </p>
      {mode === "mail" && session.status !== "unavailable" && (
        <p className="field-hint">
          {t("로그인하면 문의 내역과 답변을 이 화면에서 볼 수 있어요. ", "Sign in to see your inquiries and replies here. ")}
          <Link href={loginHref} className="text-action">
            {t("로그인", "Sign in")}
          </Link>
        </p>
      )}

      <form className="sheet inquiry-form" noValidate onSubmit={onSubmit} lang={lang}>
        <div className="resume-field">
          <span id="inquiry-category-label">{t("분류", "Category")}</span>
          <Dropdown
            id="inquiry-category"
            value={draft.category}
            descriptionId={problems.category ? hintId + "-category" : undefined}
            options={[
              { value: "", label: t("분류를 고르세요", "Choose a category") },
              ...INQUIRY_CATEGORIES.map((item) => ({
                value: item.id,
                label: english ? item.label[1] : item.label[0],
              })),
            ]}
            onChange={(value) => update({ ...draft, category: value })}
          />
          {problems.category && (
            <small id={hintId + "-category"} className="field-hint" data-invalid>
              {t("분류를 골라 주세요.", "Choose a category.")}
            </small>
          )}
        </div>

        <div className="resume-field">
          <label htmlFor="inquiry-subject">{t("제목", "Subject")}</label>
          <input
            id="inquiry-subject"
            value={draft.subject}
            maxLength={SUBJECT_MAX}
            aria-invalid={problems.subject ? true : undefined}
            aria-describedby={problems.subject ? hintId + "-subject" : undefined}
            onChange={(event) => update({ ...draft, subject: event.target.value })}
          />
          <small className="field-hint">
            {codePoints(draft.subject)}/{SUBJECT_MAX}
          </small>
          {problems.subject && (
            <small id={hintId + "-subject"} className="field-hint" data-invalid>
              {problems.subject === "long"
                ? t(`제목은 ${SUBJECT_MAX}자까지 쓸 수 있어요.`, `Keep the subject within ${SUBJECT_MAX} characters.`)
                : t("제목을 적어 주세요.", "Enter a subject.")}
            </small>
          )}
        </div>

        <div className="resume-field">
          <label htmlFor="inquiry-body">{t("내용", "Message")}</label>
          <textarea
            id="inquiry-body"
            rows={8}
            maxLength={BODY_MAX}
            value={draft.body}
            aria-invalid={problems.body ? true : undefined}
            aria-describedby={[bodyHintId, problems.body ? hintId + "-body" : null].filter(Boolean).join(" ")}
            onChange={(event) => update({ ...draft, body: event.target.value })}
          />
          <small id={bodyHintId} className="field-hint">
            {t(
              "어떤 화면에서 무엇을 하다가 생긴 일인지 적어 주세요. 이력서 내용, 주민등록번호, 다른 사이트 비밀번호 같은 개인정보는 적지 마세요.",
              "Tell us which screen you were on and what you were doing. Don't include résumé text, ID numbers or passwords for other sites.",
            )}
          </small>
          <small className="field-hint">{codePoints(draft.body)}/3,000</small>
          {problems.body && (
            <small id={hintId + "-body"} className="field-hint" data-invalid>
              {problems.body === "required" && t("내용을 적어 주세요.", "Enter a message.")}
              {problems.body === "short" && t(`내용을 ${BODY_MIN}자 이상 적어 주세요.`, `Write at least ${BODY_MIN} characters.`)}
              {problems.body === "long" && t("내용은 3,000자까지 쓸 수 있어요.", "Keep the message within 3,000 characters.")}
            </small>
          )}
        </div>

        <p className="field-hint">
          {mode === "server" ? (
            <>
              {t(
                "보낸 분류·제목·내용은 계정과 함께 서버에 저장되고, 답변을 위해 운영자가 계정 이메일과 함께 읽어요. ‘내 문의’에서 지우거나 탈퇴하면 바로 지워요.",
                "The category, subject and message are stored on our server with your account; the operator reads them with your account email to reply. They're deleted when you remove them under “My inquiries” or delete your account.",
              )}{" "}
              <Link href="/settings/privacy" className="text-action">
                {t("개인정보처리방침", "Privacy policy")}
              </Link>
            </>
          ) : (
            t(
              "메일로 보내면 보낸 주소와 내용이 사용하는 메일 서비스를 거쳐 운영자에게 전달되고, intro 서버에는 저장하지 않아요.",
              "When you send by email, your address and message reach the operator through your mail service; nothing is stored on the intro server.",
            )
          )}
        </p>

        {mode === "server" && (
          <div className="inquiry-actions">
            <button type="submit" className="action-solid" disabled={phase.kind === "sending"}>
              {phase.kind === "sending" ? t("보내는 중…", "Sending…") : t("문의 보내기", "Send")}
            </button>
          </div>
        )}
        {mode === "pending" && (
          <div className="inquiry-actions">
            <button type="button" className="action-solid" disabled>
              {t("확인 중…", "Checking…")}
            </button>
          </div>
        )}
      </form>

      {phase.kind === "sent" && (
        <p role="status" className="job-result">
          {t(
            "문의를 접수했어요. 답변이 달리면 아래 ‘내 문의’에 표시돼요.",
            "We received your message. The reply will appear under “My inquiries” below.",
          )}
        </p>
      )}
      {failure && (
        <p role="alert" className="conversion-problem">
          {failure === "login" && (
            <>
              {t("로그인이 만료돼 보내지 못했어요. 다시 로그인하거나 메일로 보내 주세요.", "Your session expired, so it wasn't sent. Sign in again or send it by email.")}{" "}
              <Link href={loginHref} className="text-action">
                {t("다시 로그인", "Sign in again")}
              </Link>
            </>
          )}
          {failure === "busy" &&
            t("문의를 너무 자주 보냈어요. 잠시 후 다시 보내거나 메일로 보내 주세요.", "You've sent too many messages. Try again later or send it by email.")}
          {failure === "invalid" && t("입력 내용을 확인해 주세요.", "Check what you entered.")}
          {failure === "unavailable" &&
            t("문의 서버에 연결할 수 없어요. 메일로 보내 주세요.", "We couldn't reach the help server. Please send it by email.")}
        </p>
      )}

      {(mode === "mail" || (failure && failure !== "invalid")) && (
        <MailFallback draft={draft} lang={lang} onInvalid={markInvalid} />
      )}
    </div>
  );
}
