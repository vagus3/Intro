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

/** 일본 공고에서 고르는 작성 언어. pending: AI로 먼저 옮길 항목 수, ready: 이미 있는 일본어 항목 수. */
export type LanguageChoice = {value: Language; onChange: (value: Language) => void; pending: number; ready: number};

export function AutofillConsent({destination, showResultTab = false, language, onConfirm, onDismiss}: {
  destination:string; showResultTab?:boolean; language?:LanguageChoice; onConfirm:()=>void | Promise<void>; onDismiss:()=>void;
}) {
  const t = useCopy();
  const name = useId();
  const converting = language?.value === "ja" && language.pending > 0;
  const japaneseStatus = !language ? "" : language.pending === 0 ? t("저장한 일본어판으로 작성해요.", "Uses your saved Japanese version.") :
    language.ready === 0 ? t("일본어판이 아직 없어요. AI가 먼저 일본어로 옮긴 뒤 작성해요(로그인 필요).", "No Japanese version yet. AI translates it first (sign-in required).") :
    t("비어 있거나 원문이 바뀐 " + language.pending + "개 항목을 AI가 먼저 옮긴 뒤 작성해요(로그인 필요).", "AI first translates " + language.pending + " empty or outdated fields (sign-in required).");
  return <ConfirmationDialog title={t("지원서 자동 작성에 동의할까요?", "Allow application autofill?")}
    description={t("‘"+destination+"’의 입력칸을 읽고 이력서 내용으로 빈칸만 채웁니다.",
      "Read the fields in “"+destination+"” and fill only empty ones using the résumé.") +
      (converting ? t(" 번역할 글은 이름·연락처·주소 같은 인적 사항을 가린 채 AI 서버로 보내요.", " Text to translate is sent to the AI server with personal details such as your name, contacts and address masked.") : "") +
      (showResultTab ? t(" 작성 결과는 해당 지원서 탭에서 보여드립니다.", " The application tab will open to show the result.") : "") +
      t(" 최종 제출은 직접 합니다.", " You review and submit the application yourself.")}
    confirmLabel={converting ? t("동의하고 변환 후 작성", "Allow, translate and fill") : t("동의하고 자동 작성", "Allow and fill")}
    onConfirm={onConfirm} onDismiss={onDismiss}>
    {language && <fieldset className="language-choice">
      <legend>{t("일본 공고예요. 어떤 언어로 작성할까요?", "This is a Japanese posting. Which language should we use?")}</legend>
      <label><input type="radio" name={name} checked={language.value === "ja"} onChange={() => language.onChange("ja")}/>
        <span><strong>{t("일본어로 작성", "Write in Japanese")}</strong><small>{japaneseStatus}</small></span></label>
      <label><input type="radio" name={name} checked={language.value === "ko"} onChange={() => language.onChange("ko")}/>
        <span><strong>{t("한국어 원본으로 작성", "Use the Korean original")}</strong>
          <small>{t("저장한 한국어 이력서를 그대로 입력해요.", "Fills in your Korean résumé as written.")}</small></span></label>
    </fieldset>}
  </ConfirmationDialog>;
}
