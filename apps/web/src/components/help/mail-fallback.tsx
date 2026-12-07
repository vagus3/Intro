"use client";

import { Mail } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui";
import { useCopy } from "@/components/display-preferences";
import { buildMailto, copyText, SUPPORT_EMAIL, validateDraft, type InquiryDraft } from "@/lib/help-mail";
import type { Lang } from "@/lib/help-faq";

type Props = {
  draft: InquiryDraft;
  lang: Lang;
  onInvalid: () => void;
};

type CopyResult = "address" | "text" | "failed";

export function MailFallback({ draft, lang, onInvalid }: Props) {
  const t = useCopy();
  const [result, setResult] = useState<CopyResult | null>(null);
  const mail = buildMailto(draft, lang);
  const invalid = Object.keys(validateDraft(draft)).length > 0;

  async function copy(text: string, done: CopyResult) {
    try {
      await navigator.clipboard.writeText(text);
      setResult(done);
    } catch {
      setResult("failed");
    }
  }

  return (
    <div className="mail-fallback">
      <a
        className="action-solid"
        href={mail.href}
        onClick={(event) => {
          if (invalid) {
            event.preventDefault();
            onInvalid();
          }
        }}
      >
        <Mail size={18} aria-hidden="true" />
        {t("메일 앱으로 보내기", "Send with your mail app")}
      </a>
      <p className="field-hint">
        {t("메일 앱이 열리지 않으면 아래 주소로 보내 주세요.", "If your mail app doesn't open, send your message to this address.")}
      </p>
      {mail.truncated && (
        <p className="field-hint">
          {t(
            "내용이 길어 메일 앱에는 앞부분만 담겨요. ‘제목·내용 복사’로 전체를 붙여 넣어 주세요.",
            "This message is long, so the mail link carries only the beginning. Use “Copy subject and message” to paste all of it.",
          )}
        </p>
      )}
      <div className="mail-address">
        <span>{SUPPORT_EMAIL}</span>
        <Button variant="secondary" onClick={() => copy(SUPPORT_EMAIL, "address")}>
          {t("주소 복사", "Copy address")}
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            if (invalid) onInvalid();
            else void copy(copyText(draft, lang), "text");
          }}
        >
          {t("제목·내용 복사", "Copy subject and message")}
        </Button>
      </div>
      <p role="status" className="field-hint">
        {result === "address" && t("주소를 복사했어요.", "Address copied.")}
        {result === "text" && t("제목과 내용을 복사했어요.", "Subject and message copied.")}
        {result === "failed" && t("복사하지 못했어요. 직접 선택해 복사해 주세요.", "Couldn't copy. Select the text and copy it yourself.")}
      </p>
    </div>
  );
}
