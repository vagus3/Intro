"use client";

import Link from "next/link";
import { useState } from "react";
import type { ResumeRecord } from "@/lib/experiences";
import type { Language } from "@/lib/job-sites";
import { localize, summarize, type Target, type TranslatedVersion } from "@/lib/translated";
import { applyChanges, translateResume, type TranslationFailure } from "@/lib/translate";
import { Alert } from "./ui-feedback";
import { ConfirmationDialog } from "./confirmation-dialog";
import { useCopy } from "./display-preferences";
import { changeTranslated, resumeStore, useTranslatedVersion } from "@/lib/resume-store";

export type ConversionProblem = {reason: TranslationFailure; detail?: string} | {reason: "partial"; missing: number};
const local = new Set(["profile.name", "profile.kana"]);

/** 언어 이름(한국어·영어 화면). */
export const targetNames: Record<Target, readonly [string, string]> = {ja:["일본어", "Japanese"], en:["영어", "English"]};
export const versionNames: Record<Target, readonly [string, string]> = {ja:["일본어판", "Japanese version"], en:["영문판", "English version"]};

/** AI로 옮길 항목 수. 일본어판의 이름 두 칸은 이 기기에서 제안하므로 세지 않는다. */
export function aiPending(record: ResumeRecord, version: TranslatedVersion, target: Target = "ja") {
  return summarize(record, version, target).pending.filter(field => !local.has(field.path)).length;
}

export function useTranslation(target: Target) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ConversionProblem | null>(null);
  async function convert(record: ResumeRecord, version: TranslatedVersion) {
    setBusy(true);
    setProblem(null);
    try {
      // 서버가 최신 인적 사항을 알고 있어야 번역 요청에서 가려진다.
      await resumeStore.flush();
      const outcome = await translateResume(target, record, version, summarize(record, version, target).pending);
      const latest = outcome.changes.length ? changeTranslated(target, current => applyChanges(current, outcome.changes)) : version;
      if (outcome.error) setProblem({reason:outcome.error.reason, detail:outcome.error.reason === "failed" ? outcome.error.message : undefined});
      else if (outcome.missing.length) setProblem({reason:"partial", missing:outcome.missing.length});
      return {...outcome, version:latest};
    } finally { setBusy(false); }
  }
  return {target, busy, problem, setProblem, convert};
}
export type Translation = ReturnType<typeof useTranslation>;

/**
 * 채용 사이트에 넣을 이력서를 언어에 맞게 준비한다. 일본어·영어를 고르면 비어 있거나 원문이 바뀐 칸을 먼저 변환하고,
 * 변환을 하나도 못 했으면(로그인·서버 문제) null을 돌려 작성을 멈춘다. 이유는 해당 언어 conversion.problem에 남는다.
 */
export function useLocalizedResume() {
  const versions = {ja:useTranslatedVersion("ja").version, en:useTranslatedVersion("en").version};
  const conversions = {ja:useTranslation("ja"), en:useTranslation("en")};
  async function prepare(record: ResumeRecord, language: Language) {
    if (language === "ko") return {record, skipped:0};
    const conversion = conversions[language];
    let version = versions[language];
    let skipped = 0;
    if (summarize(record, version, language).pending.length) {
      const outcome = await conversion.convert(record, version);
      if (outcome.error && !outcome.translated && aiPending(record, version, language)) return null;
      version = outcome.version;
      skipped = outcome.missing.length;
    }
    return {record:localize(record, version, language), skipped};
  }
  return {versions, conversions, prepare};
}

export function ConversionMessage({problem, target = "ja"}: {problem: ConversionProblem | null; target?: Target}) {
  const t = useCopy();
  if (!problem) return null;
  const here = typeof window === "undefined" ? "/dashboard" : window.location.pathname + window.location.search;
  const [versionKo, versionEn] = versionNames[target];
  const [languageKo, languageEn] = targetNames[target];
  const editor = <Link className="text-action" href={"/dashboard?view=" + target}>{t(versionKo + " 직접 작성", "Write the " + versionEn)}</Link>;
  let text = "";
  let action = null;
  if (problem.reason === "partial") {
    text = t(problem.missing + "개 항목은 변환하지 못했어요. 다시 변환하거나 직접 작성하세요.", "Could not translate " + problem.missing + " fields. Try again or write them yourself.");
  } else if (problem.reason === "login") {
    text = t("AI " + languageKo + " 변환은 로그인한 뒤 쓸 수 있어요.", "Sign in to use AI translation into " + languageEn + ".");
    action = <Link className="text-action" href={"/auth/login?next=" + encodeURIComponent(here)}>{t("로그인", "Sign in")}</Link>;
  } else if (problem.reason === "busy") {
    text = t("AI 요청이 많아요. 잠시 후 다시 시도하세요.", "Too many AI requests. Try again shortly.");
  } else if (problem.reason === "unavailable") {
    text = t("변환 서버에 연결할 수 없어요. " + versionKo + "은 직접 작성할 수도 있어요.", "Could not reach the translation server. You can also write the " + versionEn + " yourself.");
    action = editor;
  } else {
    text = problem.detail || t("변환하지 못했어요. 다시 시도하세요.", "Could not translate. Try again.");
  }
  return <Alert tone="danger" title={text} action={action} className="mt-2" />;
}

export function ConversionConsent({count, target = "ja", onConfirm, onDismiss}: {count: number; target?: Target; onConfirm: () => void | Promise<void>; onDismiss: () => void}) {
  const t = useCopy();
  const ja = target === "ja";
  return <ConfirmationDialog title={ja ? t("AI로 일본어로 변환할까요?", "Translate into Japanese with AI?") : t("AI로 영어로 변환할까요?", "Translate into English with AI?")}
    description={ja ? t("자기소개·경험 등 " + count + "개 항목을 AI 서버로 보내 일본 채용 서류에 맞는 일본어로 옮겨요. 이름·연락처·주소 같은 인적 사항은 가린 채 보내고, 결과는 계정의 일본어판에 저장돼요. 이름 읽기(フリガナ)는 이 기기에서 제안해요. 제출하기 전에 꼭 확인하세요.",
      "Send " + count + " fields such as your statement and experience to the AI server to translate them into Japanese for hiring documents. Personal details such as your name, contacts and address are masked, and the result is saved to the Japanese version in your account. The name reading (furigana) is suggested on this device. Review it before you submit.")
      : t("자기소개·경험 등 " + count + "개 항목을 AI 서버로 보내 영문 지원서에 맞는 영어로 옮겨요. 이름·연락처·주소 같은 인적 사항은 가린 채 보내고, 결과는 계정의 영문판에 저장돼요. 영문 이름은 인적 사항에 적은 값을 그대로 써요. 제출하기 전에 꼭 확인하세요.",
      "Send " + count + " fields such as your statement and experience to the AI server to translate them into English for applications. Personal details such as your name, contacts and address are masked, and the result is saved to the English version in your account. Your English name comes from your personal details. Review it before you submit.")}
    confirmLabel={t("동의하고 변환", "Allow and translate")} onConfirm={onConfirm} onDismiss={onDismiss}/>;
}
