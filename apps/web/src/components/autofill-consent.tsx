"use client";

import type { ConnectedTarget } from "@/lib/application-form";
import { ConfirmationDialog } from "./confirmation-dialog";
import { useCopy } from "./display-preferences";

export function destinationLabel(target: ConnectedTarget) {
  const address = target.host + target.path;
  return target.title ? target.title + " · " + address : address;
}

export function AutofillConsent({destination, showResultTab = false, onConfirm, onDismiss}: {
  destination:string; showResultTab?:boolean; onConfirm:()=>void | Promise<void>; onDismiss:()=>void;
}) {
  const t = useCopy();
  return <ConfirmationDialog title={t("지원서 자동 작성에 동의할까요?", "Allow application autofill?")}
    description={t("‘"+destination+"’의 입력칸을 읽고 이력서 내용으로 빈칸만 채웁니다.",
      "Read the fields in “"+destination+"” and fill only empty ones using the résumé.") +
      (showResultTab ? t(" 작성 결과는 해당 지원서 탭에서 보여드립니다.", " The application tab will open to show the result.") : "") +
      t(" 최종 제출은 직접 합니다.", " You review and submit the application yourself.")}
    confirmLabel={t("동의하고 자동 작성", "Allow and fill")} onConfirm={onConfirm} onDismiss={onDismiss}/>;
}
