"use client";

import { useId } from "react";
import type { ConnectedTarget } from "@/lib/application-form";
import type { Language } from "@/lib/job-sites";
import { ConfirmationDialog } from "./confirmation-dialog";
import { useCopy } from "./display-preferences";

export function destinationLabel(target: ConnectedTarget) {
  const address = target.host + target.path;
  return target.title ? target.title + " · " + address : address;
}

/**
 * 일본·영어 공고에서 고르는 작성 언어. target: 권하는 번역판 언어, pending: AI로 먼저 옮길 항목 수, ready: 이미 있는 번역 항목 수,
 * byTitle: 사이트가 아니라 공고 제목이 영어라서 영어를 권하는지.
 */
export type LanguageChoice = {target: "ja" | "en"; value: Language; onChange: (value: Language) => void; pending: number; ready: number; byTitle?: boolean};

/** 한국어로 쓸 때 고르는 이력서: 기본 이력서("") 또는 공고별 이력서(id). */
export type ResumeChoice = {options: {value: string; label: string}[]; value: string; onChange: (value: string) => void};

export function AutofillConsent({destination, showResultTab = false, language, resume, onConfirm, onDismiss}: {
  destination:string; showResultTab?:boolean; language?:LanguageChoice; resume?:ResumeChoice; onConfirm:()=>void | Promise<void>; onDismiss:()=>void;
}) {
  const t = useCopy();
  const name = useId();
  const resumeName = useId();
  const korean = !language || language.value === "ko";
  const converting = Boolean(language && language.value === language.target && language.pending > 0);
  const ja = language?.target === "ja";
  const versionKo = ja ? "일본어판" : "영문판", versionEn = ja ? "Japanese version" : "English version";
  const languageKo = ja ? "일본어" : "영어", languageEn = ja ? "Japanese" : "English";
  const status = !language ? "" : language.pending === 0 ? t("저장한 " + versionKo + "으로 작성해요.", "Uses your saved " + versionEn + ".") :
    language.ready === 0 ? t(versionKo + "이 아직 없어요. AI가 먼저 " + languageKo + "로 옮긴 뒤 작성해요(로그인 필요).", "No " + versionEn + " yet. AI translates it first (sign-in required).") :
    t("비어 있거나 원문이 바뀐 " + language.pending + "개 항목을 AI가 먼저 옮긴 뒤 작성해요(로그인 필요).", "AI first translates " + language.pending + " empty or outdated fields (sign-in required).");
  const legend = !language ? "" : ja ? t("일본 공고예요. 어떤 언어로 작성할까요?", "This is a Japanese posting. Which language should we use?") :
    language.byTitle ? t("공고 제목이 영어예요. 어떤 언어로 작성할까요?", "The posting title is in English. Which language should we use?") :
    t("영어 공고예요. 어떤 언어로 작성할까요?", "This is an English posting. Which language should we use?");
  return <ConfirmationDialog title={t("지원서 자동 작성에 동의할까요?", "Allow application autofill?")}
    description={t("‘"+destination+"’의 입력칸을 읽고 이력서 내용으로 빈칸만 채웁니다.",
      "Read the fields in “"+destination+"” and fill only empty ones using the résumé.") +
      (converting ? t(" 번역할 글은 이름·연락처·주소 같은 인적 사항을 가린 채 AI 서버로 보내요.", " Text to translate is sent to the AI server with personal details such as your name, contacts and address masked.") : "") +
      (showResultTab ? t(" 작성 결과는 해당 지원서 탭에서 보여드립니다.", " The application tab will open to show the result.") : "") +
      t(" 최종 제출은 직접 합니다.", " You review and submit the application yourself.")}
    confirmLabel={converting ? t("동의하고 변환 후 작성", "Allow, translate and fill") : t("동의하고 자동 작성", "Allow and fill")}
    onConfirm={onConfirm} onDismiss={onDismiss}>
    {language && <fieldset className="language-choice">
      <legend>{legend}</legend>
      <label><input type="radio" name={name} checked={language.value === language.target} onChange={() => language.onChange(language.target)}/>
        <span><strong>{t(languageKo + "로 작성", "Write in " + languageEn)}</strong><small>{status}</small></span></label>
      <label><input type="radio" name={name} checked={language.value === "ko"} onChange={() => language.onChange("ko")}/>
        <span><strong>{t("한국어 원본으로 작성", "Use the Korean original")}</strong>
          <small>{t("저장한 한국어 이력서를 그대로 입력해요.", "Fills in your Korean résumé as written.")}</small></span></label>
    </fieldset>}
    {resume && korean && resume.options.length > 1 && <fieldset className="language-choice resume-choice">
      <legend>{t("어떤 이력서로 채울까요?", "Which résumé should we use?")}</legend>
      {resume.options.map(option => <label key={option.value}>
        <input type="radio" name={resumeName} checked={resume.value === option.value} onChange={() => resume.onChange(option.value)}/>
        <span><strong>{option.value ? t("공고별 이력서 · ", "Tailored · ") + option.label : t("기본 이력서", "Main résumé")}</strong>
          <small>{option.value ? t("이 공고용으로 고른 경력·순서·문구로 채워요. 기본 이력서는 바뀌지 않아요.", "Uses the entries, order and wording you chose for this posting. Your main résumé stays the same.")
            : t("내 이력서에 쓴 그대로 채워요.", "Fills in your résumé as written.")}</small></span></label>)}
    </fieldset>}
  </ConfirmationDialog>;
}
