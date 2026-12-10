"use client";
import { useSyncExternalStore } from "react";
import { requestFeedback, FeedbackError, type AnswerFeedback, type FeedbackFailure, type FeedbackRequest } from "@/lib/feedback";

// 피드백은 이 탭의 메모리에만 둔다. 작성실에 다녀오는 클라이언트 이동은 견디고, 새로 고치면 사라진다.
export type FeedbackEntry =
  | { status: "loading"; answer: string }
  | { status: "done"; answer: string; feedback: AnswerFeedback }
  | { status: "error"; answer: string; reason: FeedbackFailure; detail?: string };

const entries = new Map<string, FeedbackEntry>();
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useFeedbackEntry(key: string): FeedbackEntry | undefined {
  return useSyncExternalStore(subscribe, () => entries.get(key), () => undefined);
}

/** 요청을 보내고 결과를 저장한다. 이미 요청 중이면 무시한다. */
export async function fetchFeedback(key: string, body: FeedbackRequest) {
  if (entries.get(key)?.status === "loading") return;
  entries.set(key, { status: "loading", answer: body.answer });
  emit();
  try {
    entries.set(key, { status: "done", answer: body.answer, feedback: await requestFeedback(body) });
  } catch (error) {
    const reason = error instanceof FeedbackError ? error.reason : "unavailable";
    const detail = error instanceof FeedbackError && reason === "failed" ? error.message : undefined;
    entries.set(key, { status: "error", answer: body.answer, reason, detail });
  }
  emit();
}

/** 요청 없이 실패 상태를 보인다(로그인 안 함, API 없음). */
export function failFeedback(key: string, answer: string, reason: FeedbackFailure) {
  entries.set(key, { status: "error", answer, reason });
  emit();
}

export function clearFeedback(key: string) {
  entries.delete(key);
  emit();
}
