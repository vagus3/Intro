"use client";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";

import { useCopy, useDisplayPreference } from "@/components/display-preferences";
import { useSession } from "@/components/auth/use-session";
import { clearFeedback, fetchFeedback, failFeedback, useFeedbackEntry, type FeedbackEntry } from "@/components/use-answer-feedback";
import { AiMark, Button, Chip } from "@/components/ui";
import { Alert } from "@/components/ui-feedback";
import { answerKey } from "@/lib/answer-drafts";
import type { AnswerFeedback, FeedbackFailure } from "@/lib/feedback";
import { feedbackRequest } from "@/lib/feedback";
import type { Posting, Question } from "@/lib/mock-data";
import { checkPosting, describeGap, type QuestionCheck } from "@/lib/posting-gaps";

type Copy = (ko: string, en: string) => string;
type Props = { posting: Posting; bodies: Record<string, string>; name?: string };

/**
 * 지원 현황 공고 한 줄의 상세 영역. 덜 쓴 부분과 문항별 AI 피드백을 접어 둔다(기본은 닫힘).
 * 제출한 지원서는 점검하지 않는다.
 */
export function PostingReview({ posting, bodies, name }: Props) {
  const t = useCopy();
  const check = useMemo(() => checkPosting(posting, bodies), [posting, bodies]);
  if (posting.status === "submitted" || posting.status === "passed") return null;
  return (
    <details className="border-t border-rule">
      <summary className="disclosure-trigger px-5 py-3 text-sm">
        <span className="font-medium text-ink">{t("문항 점검 · AI 피드백", "Checklist · AI feedback")}</span>
        <GapBadge open={check.open} blocking={check.blocking} />
        <ChevronDown size={16} aria-hidden="true" className="dropdown-chevron" />
      </summary>
      <PostingReviewBody posting={posting} bodies={bodies} name={name} />
    </details>
  );
}

/** 공고 점검 요약 칩. 막는 문제가 있으면 강조한다. */
export function GapBadge({ open, blocking }: { open: number; blocking: number }) {
  const t = useCopy();
  if (open === 0) return <Chip>{t("빠진 곳 없음", "Nothing missing")}</Chip>;
  return <Chip tone={blocking > 0 ? "over" : "plain"}>{t(`덜 쓴 부분 ${open}곳`, `${open} to finish`)}</Chip>;
}

export function PostingReviewBody({ posting, bodies, name }: Props) {
  const english = useDisplayPreference("english");
  const t: Copy = (ko, en) => (english ? en : ko);
  const check = useMemo(() => checkPosting(posting, bodies), [posting, bodies]);
  const open = check.questions.filter((c) => c.gaps.length > 0);
  const lang = posting.source === "mynavi" ? "ja" : undefined;
  return (
    <div className="flex flex-col gap-5 px-5 pb-5 pt-1 text-sm">
      <section className="flex flex-col gap-2">
        <h4 className="font-semibold text-ink">{t("덜 쓴 부분", "What's left")}</h4>
        {open.length === 0 ? (
          <p className="text-ink-soft">{t("모든 문항을 채웠고 제한 안에 들어왔어요.", "Every question is answered and within its limit.")}</p>
        ) : (
          <ol className="flex flex-col gap-1.5">
            {open.map((c) => <GapRow key={c.question.id} check={c} lang={lang} t={t} />)}
          </ol>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h4 className="flex items-center gap-2 font-semibold text-ink">
          <AiMark />
          {t("AI 피드백", "AI feedback")}
        </h4>
        <p className="text-2xs text-ink-soft">
          {t(
            "답변 하나를 AI 서버로 보내 피드백을 받아요. 이름·이메일·전화번호는 가린 채 보내고, 서버는 답변도 피드백도 저장하지 않아요.",
            "Sends one answer to the AI server for feedback. Your name, email and phone number are masked, and the server keeps neither the answer nor the feedback.",
          )}
        </p>
        <ol className="flex flex-col gap-2.5">
          {posting.questions.map((q, i) => (
            <FeedbackItem
              key={q.id}
              posting={posting}
              question={q}
              index={i}
              body={bodies[q.id] ?? q.body}
              name={name}
              english={english}
            />
          ))}
        </ol>
      </section>
    </div>
  );
}

function GapRow({ check, lang, t }: { check: QuestionCheck; lang: string | undefined; t: Copy }) {
  const blocking = check.gaps.some((g) => g.kind !== "short");
  const label = check.gaps.map((g) => describeGap(g, check.question.limit.basis, t)).join(" · ");
  return (
    <li className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2">
      <span className="text-ink-soft">{t(`문항 ${check.index + 1}`, `Q${check.index + 1}`)}</span>
      <span>
        <span className="text-ink" lang={lang}>{check.question.short}</span>{" "}
        <span className={blocking ? "font-medium text-over" : "text-ink-soft"}>{label}</span>
      </span>
    </li>
  );
}

function FeedbackItem({
  posting,
  question,
  index,
  body,
  name,
  english,
}: {
  posting: Posting;
  question: Question;
  index: number;
  body: string;
  name?: string;
  english: boolean;
}) {
  const t: Copy = (ko, en) => (english ? en : ko);
  const key = answerKey(posting.id, question.id);
  const entry = useFeedbackEntry(key);
  const session = useSession();
  const lang = posting.source === "mynavi" ? "ja" : undefined;
  const number = index + 1;
  const empty = body.trim() === "";
  const busy = entry?.status === "loading";
  const stale = entry?.status === "done" && entry.answer !== body;

  function ask() {
    // 로그인 여부와 API 연결 상태를 먼저 본다. 확인되지 않은 요청은 보내지 않는다.
    if (session.status === "anonymous") return failFeedback(key, body, "login");
    if (session.status === "unavailable") return failFeedback(key, body, "unavailable");
    void fetchFeedback(key, feedbackRequest(posting, question, body, { name, lang: english ? "en" : "ko" }));
  }

  return (
    <li className="rounded-control border border-rule p-3">
      <div className="flex items-baseline gap-2.5">
        <span className="text-2xs tabular-nums text-ink-faint" aria-hidden="true">{number}</span>
        <span className="text-ink" lang={lang}>{question.short}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          disabled={empty || busy}
          onClick={ask}
          aria-label={t(`문항 ${number}: AI 피드백 받기`, `Question ${number}: Get AI feedback`)}
        >
          {busy
            ? t("만드는 중…", "Working…")
            : entry?.status === "done"
              ? t("다시 받기", "Get again")
              : t("AI 피드백 받기", "Get AI feedback")}
        </Button>
        {entry?.status === "done" ? (
          <Button variant="quiet" onClick={() => clearFeedback(key)} aria-label={t(`문항 ${number} 피드백 닫기`, `Close question ${number} feedback`)}>
            {t("닫기", "Close")}
          </Button>
        ) : null}
        {empty ? <span className="text-2xs text-ink-soft">{t("답변을 쓰면 피드백을 받을 수 있어요.", "Write an answer to get feedback.")}</span> : null}
      </div>
      <span role="status" className="sr-only">
        {busy
          ? t("AI 피드백을 만드는 중이에요.", "Getting AI feedback.")
          : entry?.status === "done"
            ? t("AI 피드백이 준비됐어요.", "AI feedback is ready.")
            : ""}
      </span>
      {entry?.status === "error" ? <FeedbackProblemNote entry={entry} t={t} /> : null}
      {entry?.status === "done" ? (
        <div className="mt-3 flex flex-col gap-2 border-t border-rule pt-3">
          {stale ? (
            <p className="font-medium text-soon text-2xs">
              {t("피드백을 받은 뒤 답변이 바뀌었어요. 다시 받아 보세요.", "The answer changed after this feedback. Get it again.")}
            </p>
          ) : null}
          <FeedbackCard feedback={entry.feedback} label={t(`문항 ${number} AI 피드백`, `Question ${number} AI feedback`)} lang={lang} t={t} />
        </div>
      ) : null}
    </li>
  );
}

function FeedbackProblemNote({ entry, t }: { entry: Extract<FeedbackEntry, { status: "error" }>; t: Copy }) {
  const reason: FeedbackFailure = entry.reason;
  if (reason === "login") {
    return (
      <Alert
        tone="danger"
        title={t("AI 피드백은 로그인한 뒤 받을 수 있어요.", "Sign in to get AI feedback.")}
        action={<Link href="/auth/login?next=%2Foverview" className="font-medium text-action">{t("로그인", "Sign in")}</Link>}
      />
    );
  }
  const message =
    reason === "unavailable"
      ? t("AI 서버에 연결할 수 없어요. 덜 쓴 부분 점검은 AI 없이도 볼 수 있어요.", "Could not reach the AI server. The checklist works without AI.")
      : reason === "busy"
        ? t("AI 요청이 많아요. 잠시 후 다시 시도하세요.", "Too many AI requests. Try again shortly.")
        : entry.detail || t("피드백을 받지 못했어요. 다시 시도하세요.", "Could not get feedback. Try again.");
  return <Alert tone="danger" title={message} />;
}

function FeedbackCard({ feedback, label, lang, t }: { feedback: AnswerFeedback; label: string; lang: string | undefined; t: Copy }) {
  return (
    <section aria-label={label} className="flex flex-col gap-2 text-sm">
      <h5 className="font-semibold text-ink">{t("요약", "Summary")}</h5>
      <p className="text-ink">{feedback.summary}</p>
      <h5 className="font-semibold text-ink">{t("잘한 점", "What works")}</h5>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-ink">
        {feedback.strengths.map((s) => <li key={s}>{s}</li>)}
      </ul>
      <h5 className="font-semibold text-ink">{t("고칠 점", "What to improve")}</h5>
      {feedback.improvements.length > 0 ? (
        <ol className="flex flex-col gap-3">
          {feedback.improvements.map((item, i) => <FeedbackProblem key={i} item={item} lang={lang} />)}
        </ol>
      ) : (
        <p className="text-ink-soft">{t("고칠 점을 찾지 못했어요.", "No changes suggested.")}</p>
      )}
      <p className="mt-1 flex items-start gap-2 text-2xs text-ink-soft">
        <AiMark />
        {t(
          "AI가 만든 피드백이에요. 틀릴 수 있으니 고칠지는 직접 정하세요. 새로 고치면 사라져요.",
          "AI-generated feedback can be wrong, so decide what to change yourself. It disappears when you reload.",
        )}
      </p>
    </section>
  );
}

function FeedbackProblem({ item, lang }: { item: AnswerFeedback["improvements"][number]; lang: string | undefined }) {
  return (
    <li className="flex flex-col gap-1">
      <span className="font-medium text-ink">{item.issue}</span>
      {item.quote ? (
        <blockquote className="border-l-2 border-rule-strong pl-3 font-serif text-ink-soft" lang={lang}>
          {item.quote}
        </blockquote>
      ) : null}
      <span className="text-ink-soft">{item.suggestion}</span>
    </li>
  );
}
