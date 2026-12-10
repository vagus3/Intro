"use client";

import { useState } from "react";

import { useSession } from "@/components/auth/use-session";
import { useCopy } from "@/components/display-preferences";
import type { FaqCategoryId } from "@/lib/help-faq";
import { EMPTY_DRAFT, SUBJECT_MAX, type InquiryDraft } from "@/lib/help-mail";
import type { SearchCategory } from "@/lib/help-search";

import { FaqBoard } from "./faq-board";
import { InquiryForm } from "./inquiry-form";
import { MyInquiries } from "./my-inquiries";
import { useMyInquiries } from "./use-inquiries";

export function HelpCenter() {
  const t = useCopy();
  const session = useSession();
  const userId = session.status === "authenticated" ? session.user.id : null;
  const inquiries = useMyInquiries(userId);
  const [draft, setDraft] = useState<InquiryDraft>(EMPTY_DRAFT);

  // FAQ에서 찾지 못한 검색어와 분류를 문의 초안으로 옮긴다. 이미 적은 내용은 덮어쓰지 않는다.
  function askAbout(query: string, category: SearchCategory) {
    const subject = [...query.trim()].slice(0, SUBJECT_MAX).join("");
    const nextCategory: FaqCategoryId | "" = category === "all" ? "" : category;
    setDraft((prev) => ({
      ...prev,
      category: prev.category || nextCategory,
      subject: prev.subject || subject,
    }));
    requestAnimationFrame(() => document.getElementById("inquiry-subject")?.focus());
  }

  return (
    <div className="workspace-page help-page" lang={t("ko", "en")}>
      <header className="work-heading">
        <div>
          <h1>{t("고객센터", "Help center")}</h1>
          <p>
            {t(
              "자주 묻는 질문에서 먼저 찾아보고, 해결되지 않으면 문의를 남겨 주세요.",
              "Search the FAQ first. If it doesn't answer your question, send us a message.",
            )}
          </p>
        </div>
        <a href="#inquiry" className="text-action">
          {t("바로 문의하기", "Contact us")}
        </a>
      </header>

      <section id="faq" aria-labelledby="faq-heading" className="help-section">
        <h2 id="faq-heading">{t("자주 묻는 질문", "Frequently asked questions")}</h2>
        <FaqBoard onAsk={askAbout} />
      </section>

      <section id="inquiry" aria-labelledby="inquiry-heading" className="help-section">
        <h2 id="inquiry-heading">{t("문의하기", "Contact us")}</h2>
        <InquiryForm draft={draft} onDraftChange={setDraft} onCreated={inquiries.add} />
      </section>

      {session.status === "authenticated" && (
        <section id="my-inquiries" className="help-section">
          <MyInquiries
            status={inquiries.status === "idle" ? "loading" : inquiries.status}
            items={inquiries.items}
            onRetry={inquiries.retry}
            onRemove={inquiries.remove}
          />
        </section>
      )}
    </div>
  );
}
