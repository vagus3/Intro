"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";

import { ConfirmationDialog } from "@/components/confirmation-dialog";
import { useCopy, useDisplayPreference } from "@/components/display-preferences";
import { Chip } from "@/components/ui";
import { Alert } from "@/components/ui-feedback";
import { pick } from "@/lib/help-faq";
import { INQUIRY_CATEGORIES } from "@/lib/help-mail";
import { deleteInquiry, type Inquiry } from "@/lib/inquiries";

type Props = {
  status: "idle" | "loading" | "ready" | "error";
  items: Inquiry[];
  onRetry: () => void;
  onRemove: (id: string) => void;
};

export function MyInquiries({ status, items, onRetry, onRemove }: Props) {
  const t = useCopy();
  const english = useDisplayPreference("english");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const dateText = (iso: string) =>
    new Date(iso).toLocaleDateString(t("ko-KR", "en-US"), { year: "numeric", month: "short", day: "numeric" });
  const dateTimeText = (iso: string) =>
    new Date(iso).toLocaleString(t("ko-KR", "en-US"), { dateStyle: "medium", timeStyle: "short" });
  const categoryText = (id: string) => {
    const found = INQUIRY_CATEGORIES.find((item) => item.id === id);
    return found ? pick(found.label, english ? "en" : "ko") : id;
  };

  return (
    <>
      <h2 id="my-inquiries-heading" tabIndex={-1}>
        {t("내 문의", "My inquiries")} ({items.length})
      </h2>

      {status === "loading" && <p role="status">{t("불러오는 중…", "Loading…")}</p>}
      {status === "error" && (
        <Alert
          tone="danger"
          title={t("문의 내역을 불러오지 못했어요.", "Couldn't load your inquiries.")}
          action={<button type="button" className="text-action" onClick={onRetry}>{t("다시 시도", "Try again")}</button>}
        />
      )}
      {status === "ready" && items.length === 0 && (
        <p className="field-hint">{t("아직 보낸 문의가 없어요.", "You haven't sent any inquiries yet.")}</p>
      )}
      <p role="status" className="field-hint">
        {notice}
      </p>

      {status === "ready" && items.length > 0 && (
        <ul className="my-inquiries">
          {items.map((item) => {
            const answered = item.status === "answered";
            return (
              <li key={item.id}>
                <details className="my-inquiry">
                  <summary className="disclosure-trigger">
                    <Chip tone={answered ? "accent" : "plain"}>
                      {answered ? t("답변 완료", "Answered") : t("접수", "Received")}
                    </Chip>
                    <strong>{item.subject}</strong>
                    <small>
                      {categoryText(item.category)} · {dateText(item.created_at)}
                    </small>
                    <ChevronDown className="dropdown-chevron" aria-hidden="true" />
                  </summary>
                  <div className="my-inquiry-body">
                    <p className="my-inquiry-label">{t("보낸 내용", "Your message")}</p>
                    <p className="my-inquiry-text">{item.body}</p>
                    <p className="field-hint">
                      {t(`보낸 시각 ${dateTimeText(item.created_at)}`, `Sent ${dateTimeText(item.created_at)}`)}
                    </p>
                    {answered ? (
                      <div className="my-inquiry-answer">
                        <p className="my-inquiry-label">
                          {t(
                            `운영자 답변 · ${dateTimeText(item.answered_at ?? item.created_at)}`,
                            `Reply · ${dateTimeText(item.answered_at ?? item.created_at)}`,
                          )}
                        </p>
                        <p className="my-inquiry-text">{item.answer}</p>
                      </div>
                    ) : (
                      <p className="field-hint">
                        {t(
                          "답변을 준비하고 있어요. 답변이 달리면 상태가 ‘답변 완료’로 바뀌어요.",
                          "We're preparing a reply. The status changes to Answered when it's ready.",
                        )}
                      </p>
                    )}
                    <button type="button" className="text-action" onClick={() => setDeleting(item.id)}>
                      {t("이 문의 삭제", "Delete this inquiry")}
                    </button>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}

      {deleting && (
        <ConfirmationDialog
          destructive
          title={t("문의를 삭제할까요?", "Delete this inquiry?")}
          description={t(
            "삭제하면 나와 운영자 모두 이 문의와 답변을 볼 수 없어요. 되돌릴 수 없어요.",
            "Neither you nor the operator will be able to see this inquiry or its reply. This can't be undone.",
          )}
          confirmLabel={t("삭제", "Delete")}
          failureMessage={t("삭제하지 못했어요. 다시 시도해 주세요.", "Couldn't delete it. Try again.")}
          fallbackFocusId="my-inquiries-heading"
          onConfirm={async () => {
            const id = deleting;
            await deleteInquiry(id);
            onRemove(id);
            setNotice(t("문의를 삭제했어요.", "Inquiry deleted."));
          }}
          onDismiss={() => setDeleting(null)}
        />
      )}
    </>
  );
}
