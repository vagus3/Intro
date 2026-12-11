"use client";

import clsx from "clsx";
import { ChevronDown } from "lucide-react";

import { useCopy } from "@/components/display-preferences";
import { Chip, DDay } from "@/components/ui";
import type { Posting } from "@/lib/mock-data";
import type { BankCard } from "@/lib/vault-items";
import { postingTarget, rankPostings, suggestRefs, type FitLevel, type TermMatch } from "@/lib/vault-match";

import { PostingDetail } from "./recommend-panel";

type Props = {
  postings: readonly Posting[];
  selected: BankCard[];
  allCards: BankCard[];
  postingId: string;
  name: string;
  onPosting: (id: string) => void;
  onPick: (refs: string[]) => void;
};

const FIT: Record<FitLevel, { ko: string; en: string; tone: "accent" | "mark" | "plain"; bar: string }> = {
  strong: { ko: "잘 맞아요", en: "Strong fit", tone: "accent", bar: "bg-accent" },
  some: { ko: "보통", en: "Some fit", tone: "mark", bar: "bg-accent/55" },
  weak: { ko: "아직 약해요", en: "Weak fit", tone: "plain", bar: "bg-ink-faint" },
  none: { ko: "비교할 정보 없음", en: "Nothing to compare", tone: "plain", bar: "bg-rule-strong" },
};

const count = (rows: TermMatch[]) => `${rows.filter(row => row.matched).length}/${rows.length}`;

/** 오른쪽 '맞는 공고'. 고른 경험(없으면 보관함 전체)과 잘 맞는 순서로 공고를 보여 주고, 누르면 그 자리에서 펼친다. */
export function PostingSidebar({ postings, selected, allCards, postingId, name, onPosting, onPick }: Props) {
  const t = useCopy();
  const basis = selected.length ? selected : allCards;
  const ranked = rankPostings(postings, basis);

  return (
    <section aria-labelledby="postings-heading" id="posting-sidebar" className="sheet flex flex-col gap-4 p-4 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:self-start lg:overflow-y-auto">
      <div className="flex flex-col gap-1">
        <h2 id="postings-heading" tabIndex={-1} className="text-lg font-semibold">
          {t("맞는 공고", "Matching postings")}
        </h2>
        <p role="status" className="text-sm text-ink-soft">
          {allCards.length === 0
            ? t("경험을 추가하면 잘 맞는 공고부터 보여 드려요.", "Add experiences to see the best-matching postings first.")
            : selected.length
              ? t(`고른 경험 ${selected.length}개와 잘 맞는 순서예요.`, `Ordered by fit with your ${selected.length} picked items.`)
              : t("보관함 전체와 잘 맞는 순서예요. 경험을 고르면 그 조합으로 다시 계산해요.", "Ordered by fit with your whole library. Pick items to recalculate for that set.")}
        </p>
      </div>

      <ul className="flex flex-col gap-2.5" aria-label={t("공고 목록", "Postings")}>
        {ranked.map(({ posting, fit }) => {
          const open = posting.id === postingId;
          const label = FIT[fit.level];
          const japanese = posting.source === "mynavi";
          const percent = Math.round(fit.score * 100);
          return (
            <li key={posting.id} className={clsx("rounded-control border", open ? "border-accent bg-accent-wash/40" : "border-rule")}>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={`posting-detail-${posting.id}`}
                onClick={() => onPosting(open ? "" : posting.id)}
                className="flex w-full flex-col gap-2 rounded-control p-3 text-left hover:bg-accent-wash/60"
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block font-semibold text-ink" lang={japanese ? "ja" : undefined}>{posting.company}</span>
                    <span className="block text-sm text-ink-soft" lang={japanese ? "ja" : undefined}>{posting.role}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <DDay days={posting.dday} />
                    <ChevronDown size={18} aria-hidden="true" className={clsx("text-ink-soft transition-transform motion-reduce:transition-none", open && "rotate-180")} />
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <Chip tone={label.tone}>{t(label.ko, label.en)}</Chip>
                  {fit.level !== "none" ? (
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-rule" aria-hidden="true">
                      <span className={clsx("block h-full rounded-full", label.bar)} style={{ width: `${percent}%` }} />
                    </span>
                  ) : null}
                </span>
                {fit.level !== "none" ? (
                  <span className="text-sm text-ink">
                    {t("필수", "Required")} {count(fit.match.required)} · {t("우대", "Preferred")} {count(fit.match.preferred)} · {t("인재상", "Talent")} {count(fit.match.talent)}
                  </span>
                ) : null}
                {fit.missing.length ? (
                  <span className="text-sm text-ink-soft">
                    {t("아직 없음", "Not yet")}: {fit.missing.slice(0, 4).join(", ")}
                    {fit.missing.length > 4 ? t(` 외 ${fit.missing.length - 4}개`, ` +${fit.missing.length - 4}`) : ""}
                  </span>
                ) : null}
              </button>
              {open ? (
                <div id={`posting-detail-${posting.id}`} className="px-3 pb-3">
                  <PostingDetail
                    key={posting.id}
                    posting={posting}
                    selected={selected}
                    allCards={allCards}
                    name={name}
                    canPick={suggestRefs(postingTarget(posting), allCards).length > 0}
                    onPick={() => onPick(suggestRefs(postingTarget(posting), allCards))}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
