"use client";
import { useMemo, useSyncExternalStore } from "react";
import { answersStorageKey, parseAnswerDrafts, postingBodies, withAnswer, type AnswerDrafts } from "@/lib/answer-drafts";
import type { Posting } from "@/lib/mock-data";

// use-resume.ts와 같은 구조: 저장소가 막혀 있으면 메모리 값을 쓰고, 다른 탭과 같은 탭의 변경을 구독한다.
const change = "intro-answers-changed";
let volatile: string | null | undefined;
function read() {
  if (volatile !== undefined) return volatile;
  try { return localStorage.getItem(answersStorageKey); } catch { return null; }
}
function listen(notify: () => void) {
  const sync = (event: StorageEvent) => {
    if (event.key === answersStorageKey || event.key === null) { volatile = undefined; notify(); }
  };
  window.addEventListener("storage", sync);
  window.addEventListener(change, notify);
  return () => { window.removeEventListener("storage", sync); window.removeEventListener(change, notify); };
}

export function useAnswerDrafts(): AnswerDrafts {
  const raw = useSyncExternalStore(listen, read, () => null);
  return useMemo(() => parseAnswerDrafts(raw), [raw]);
}

/** 공고의 문항별 답변(저장한 답 우선). 서버 HTML은 목데이터 답으로 그려지고, 하이드레이션 뒤 저장한 답으로 바뀐다. */
export function usePostingBodies(posting: Pick<Posting, "id" | "questions">): Record<string, string> {
  const drafts = useAnswerDrafts();
  return useMemo(() => postingBodies(drafts, posting), [drafts, posting]);
}

export function saveAnswerDraft(postingId: string, questionId: string, body: string): boolean {
  const raw = JSON.stringify(withAnswer(parseAnswerDrafts(read()), postingId, questionId, body));
  let saved = true;
  try {
    localStorage.setItem(answersStorageKey, raw);
    volatile = undefined;
  } catch {
    volatile = raw;
    saved = false;
  }
  window.dispatchEvent(new Event(change));
  return saved;
}
