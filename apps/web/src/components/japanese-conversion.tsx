"use client";

import Link from "next/link";
import { useState } from "react";
import type { ResumeRecord } from "@/lib/experiences";
import { localize, summarize, type JapaneseVersion } from "@/lib/japanese";
import type { Language } from "@/lib/job-sites";
import { applyChanges, convertToJapanese, type TranslationFailure } from "@/lib/translate";
import { ConfirmationDialog } from "./confirmation-dialog";
import { useCopy } from "./display-preferences";
import { changeJapanese, resumeStore, useJapaneseVersion } from "@/lib/resume-store";

export type ConversionProblem = {reason: TranslationFailure; detail?: string} | {reason: "partial"; missing: number};
const local = new Set(["profile.name", "profile.kana"]);

/** AI로 옮길 항목 수. 이름 두 칸은 이 기기에서 제안하므로 세지 않는다. */
export function aiPending(record: ResumeRecord, version: JapaneseVersion) {
  return summarize(record, version).pending.filter(field => !local.has(field.path)).length;
}

export function useJapaneseConversion() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ConversionProblem | null>(null);
  async function convert(record: ResumeRecord, version: JapaneseVersion) {
    setBusy(true);
    setProblem(null);
    try {
      // 서버가 최신 인적 사항을 알고 있어야 번역 요청에서 가려진다.
      await resumeStore.flush();
      const outcome = await convertToJapanese(record, version, summarize(record, version).pending);
      const latest = outcome.changes.length ? changeJapanese(current => applyChanges(current, outcome.changes)) : version;
      if (outcome.error) setProblem({reason:outcome.error.reason, detail:outcome.error.reason === "failed" ? outcome.error.message : undefined});
      else if (outcome.missing.length) setProblem({reason:"partial", missing:outcome.missing.length});
      return {...outcome, version:latest};
    } finally { setBusy(false); }
  }
  return {busy, problem, setProblem, convert};
}

/**
 * 채용 사이트에 넣을 이력서를 언어에 맞게 준비한다. 일본어를 고르면 비어 있거나 원문이 바뀐 칸을 먼저 변환하고,
 * 변환을 하나도 못 했으면(로그인·서버 문제) null을 돌려 작성을 멈춘다. 이유는 conversion.problem에 남는다.
 */
export function useLocalizedResume() {
  const japanese = useJapaneseVersion().version;
  const conversion = useJapaneseConversion();
  async function prepare(record: ResumeRecord, language: Language) {
    if (language === "ko") return {record, skipped:0};
    let version = japanese;
    let skipped = 0;
    if (summarize(record, version).pending.length) {
      const outcome = await conversion.convert(record, version);
      if (outcome.error && !outcome.translated && aiPending(record, version)) return null;
      version = outcome.version;
      skipped = outcome.missing.length;
    }
    return {record:localize(record, version), skipped};
  }
  return {japanese, conversion, prepare};
}

export function ConversionMessage({problem}: {problem: ConversionProblem | null}) {
  const t = useCopy();
  if (!problem) return null;
  const here = typeof window === "undefined" ? "/dashboard" : window.location.pathname + window.location.search;
  const editor = <Link className="text-action" href="/dashboard?view=ja">{t("일본어판 직접 작성", "Write the Japanese version")}</Link>;
  let text = "";
  let action = null;
  if (problem.reason === "partial") {
    text = t(problem.missing + "개 항목은 변환하지 못했어요. 다시 변환하거나 직접 작성하세요.", "Could not translate " + problem.missing + " fields. Try again or write them yourself.");
  } else if (problem.reason === "login") {
    text = t("AI 일본어 변환은 로그인한 뒤 쓸 수 있어요.", "Sign in to use AI translation into Japanese.");
    action = <Link className="text-action" href={"/auth/login?next=" + encodeURIComponent(here)}>{t("로그인", "Sign in")}</Link>;
  } else if (problem.reason === "busy") {
    text = t("AI 요청이 많아요. 잠시 후 다시 시도하세요.", "Too many AI requests. Try again shortly.");
  } else if (problem.reason === "unavailable") {
    text = t("변환 서버에 연결할 수 없어요. 일본어판은 직접 작성할 수도 있어요.", "Could not reach the translation server. You can also write the Japanese version yourself.");
    action = editor;
  } else {
    text = problem.detail || t("변환하지 못했어요. 다시 시도하세요.", "Could not translate. Try again.");
  }
  return <p role="alert" className="conversion-problem"><span>{text}</span>{action}</p>;
}

export function ConversionConsent({count, onConfirm, onDismiss}: {count: number; onConfirm: () => void | Promise<void>; onDismiss: () => void}) {
  const t = useCopy();
  return <ConfirmationDialog title={t("AI로 일본어로 변환할까요?", "Translate into Japanese with AI?")}
    description={t("자기소개·경험 등 " + count + "개 항목을 AI 서버로 보내 일본 채용 서류에 맞는 일본어로 옮겨요. 이름·연락처·주소 같은 인적 사항은 가린 채 보내고, 결과는 계정의 일본어판에 저장돼요. 이름 읽기(フリガナ)는 이 기기에서 제안해요. 제출하기 전에 꼭 확인하세요.",
      "Send " + count + " fields such as your statement and experience to the AI server to translate them into Japanese for hiring documents. Personal details such as your name, contacts and address are masked, and the result is saved to the Japanese version in your account. The name reading (furigana) is suggested on this device. Review it before you submit.")}
    confirmLabel={t("동의하고 변환", "Allow and translate")} onConfirm={onConfirm} onDismiss={onDismiss}/>;
}
