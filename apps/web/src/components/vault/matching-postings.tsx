"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { ConfirmationDialog } from "@/components/confirmation-dialog";
import { useCopy } from "@/components/display-preferences";
import { Chip, DDay } from "@/components/ui";
import type { Posting } from "@/lib/mock-data";
import { createVariant, selectionOrder } from "@/lib/resume-variants";
import { LIMITS, type BankCard } from "@/lib/vault-items";
import { postingTarget, rankPostings, suggestRefs, type FitLevel, type TermMatch } from "@/lib/vault-match";
import { useVariantsSnapshot, variantStore } from "@/lib/vault-store";

const fold = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
const postingText = (posting: Posting) =>
  [posting.company, posting.role, ...(posting.talent ?? []), ...(posting.stack?.required ?? []), ...(posting.stack?.preferred ?? []), ...posting.keywords.map(k => k.label)].join(" ");

const FIT_LABEL: Record<FitLevel, [string, string]> = {
  strong: ["잘 맞아요", "Strong fit"],
  some: ["보통", "Some fit"],
  weak: ["약해요", "Weak fit"],
  none: ["비교할 정보 없음", "Nothing to compare"],
};

type Props = {
  /** 보관함 전체. 추천 조합은 여기서 고른다. */
  cards: BankCard[];
  /** 고른 항목. 비어 있으면 보관함 전체로 순위를 매긴다. */
  selected: BankCard[];
  postingId: string;
  postingOptions: readonly Posting[];
  /** 사이드바 검색어: 회사·직무·인재상·기술·키워드에 들어 있는 공고만 보인다(고른 공고는 늘 보인다). */
  query?: string;
  editable: boolean;
  onPosting: (id: string) => void;
  onSelect: (refs: string[]) => void;
};

/**
 * 오른쪽 '맞는 공고': 고른 조합(없으면 보관함 전체)이 공고를 얼마나 채우는지로 순위를 매긴다. AI를 쓰지 않는다.
 * 공고를 고르면 그 공고에 맞는 조합을 골라 주고, 고른 조합으로 공고별 이력서를 만든다.
 */
export function MatchingPostings({ cards, selected, postingId, postingOptions, editable, onPosting, onSelect, query = "" }: Props) {
  const t = useCopy();
  const router = useRouter();
  const variantSnap = useVariantsSnapshot();
  const [replacing, setReplacing] = useState(false);
  const [message, setMessage] = useState<{ key: string; text: string; alert?: boolean } | null>(null);

  const basis = selected.length ? selected : cards;
  const ranked = useMemo(() => rankPostings(postingOptions, basis), [postingOptions, basis]);
  const shown = useMemo(() => {
    const folded = fold(query);
    if (!folded) return ranked;
    return ranked.filter(({ posting: entry }) => entry.id === postingId || fold(postingText(entry)).includes(folded));
  }, [ranked, query, postingId]);
  const posting = postingOptions.find(entry => entry.id === postingId);
  const target = useMemo(() => (posting ? postingTarget(posting) : null), [posting]);
  const suggestion = useMemo(() => (target ? suggestRefs(target, cards) : []), [target, cards]);
  const existing = variantSnap.value.find(variant => variant.posting === postingId);
  const shownMessage = message?.key === postingId ? message : null;

  const count = (rows: TermMatch[]) => `${rows.filter(row => row.matched).length}/${rows.length}`;

  function pickSuggestion() {
    onSelect(suggestion);
    setMessage({
      key: postingId,
      text: t(`이 공고에 맞는 항목 ${suggestion.length}개를 골랐어요.`, `Picked ${suggestion.length} items for this posting.`),
    });
  }

  function build() {
    setReplacing(false);
    if (!posting || selected.length === 0) return;
    const now = new Date().toISOString();
    const order = selectionOrder(selected);
    if (existing) {
      variantStore.change(current => current.map(variant => (variant.id === existing.id ? { ...variant, order, updated: now } : variant)));
    } else {
      if (variantSnap.value.length >= LIMITS.variants) {
        setMessage({ key: postingId, text: t("공고별 이력서는 30개까지 만들 수 있어요.", "You can keep up to 30 résumés by posting."), alert: true });
        return;
      }
      const base = createVariant({ id: posting.id, company: posting.company, role: posting.role }, selected, now, crypto.randomUUID());
      variantStore.change(current => [...current, { ...base, order }]);
    }
    router.push(`/vault?view=resumes&posting=${encodeURIComponent(posting.id)}`, { scroll: false });
  }

  return (
    <section aria-labelledby="matching-heading" className="sheet flex flex-col gap-4 p-5">
      <div className="flex flex-col gap-1">
        <h2 id="matching-heading" tabIndex={-1} className="text-lg font-semibold">
          {t("맞는 공고", "Matching postings")}
        </h2>
        <p className="text-sm text-ink-soft" aria-live="polite">
          {selected.length
            ? t(`고른 ${selected.length}개로 비교했어요.`, `Compared with the ${selected.length} items you picked.`)
            : t("보관함 전체로 비교했어요. 항목을 고르면 그 조합으로 다시 비교해요.", "Compared with your whole library. Pick items to compare that set instead.")}
        </p>
      </div>

      {query.trim() ? (
        <p role="status" className="text-sm text-ink-soft">
          {shown.length ? t(`공고 ${ranked.length}개 중 ${shown.length}개`, `${shown.length} of ${ranked.length} postings`) : t("검색과 맞는 공고가 없어요.", "No postings match.")}
        </p>
      ) : null}
      <ol aria-label={t("맞는 순서", "Best fit first")} className="flex flex-col gap-2">
        {shown.map(({ posting: entry, fit }) => {
          const current = entry.id === postingId;
          return (
            <li key={entry.id}>
              <button
                type="button"
                aria-pressed={current}
                onClick={() => onPosting(current ? "" : entry.id)}
                className={clsx(
                  "flex w-full flex-col gap-1.5 rounded-control border p-3 text-left transition-colors",
                  current ? "border-accent bg-accent-wash/60" : "border-rule bg-sheet hover:border-ink",
                )}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block font-semibold text-ink">{entry.company}</span>
                    <span className="block text-sm text-ink-soft">{entry.role}</span>
                  </span>
                  <DDay days={entry.dday} />
                </span>
                <span className="flex flex-wrap items-center gap-2 text-2xs text-ink-soft">
                  <Chip tone={fit.level === "strong" ? "accent" : "plain"}>{t(...FIT_LABEL[fit.level])}</Chip>
                  {fit.level !== "none" ? (
                    <span>
                      {t("필수", "Required")} {count(fit.match.required)} · {t("인재상", "Talent")} {count(fit.match.talent)} · {t("우대", "Preferred")} {count(fit.match.preferred)}
                    </span>
                  ) : null}
                </span>
                {fit.missing.length ? (
                  <span className="text-2xs text-ink-soft">
                    {t("아직 없음", "Missing")}: {fit.missing.slice(0, 4).join(", ")}
                    {fit.missing.length > 4 ? t(` 외 ${fit.missing.length - 4}개`, ` +${fit.missing.length - 4}`) : ""}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ol>

      {posting ? (
        <div className="flex flex-col gap-3 border-t border-rule pt-4">
          <h3 className="font-semibold">{t(`${posting.company}에 낼 조합`, `A set for ${posting.company}`)}</h3>
          {suggestion.length ? (
            <p className="text-sm text-ink-soft">
              {t(
                `공고의 필수·우대 기술과 인재상을 보관함 항목 ${suggestion.length}개로 채울 수 있어요. 같은 이름의 기술 스택을 먼저 쓰고, 나머지는 가장 많이 채우는 경험부터 골라요.`,
                `${suggestion.length} items cover this posting's skills and talent. Skills with the same name come first, then the experiences that cover the most.`,
              )}
            </p>
          ) : (
            <p className="text-sm text-ink-soft">{t("보관함에 이 공고의 기술·인재상과 맞는 항목이 아직 없어요.", "Nothing in your library matches this posting's skills or talent yet.")}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={suggestion.length === 0}
              onClick={pickSuggestion}
              className="h-9 rounded-control border border-rule-strong bg-sheet px-3.5 text-sm font-medium text-ink hover:border-ink disabled:opacity-50"
            >
              {t("이 공고에 맞게 고르기", "Pick for this posting")}
            </button>
            <button
              type="button"
              disabled={!editable || selected.length === 0}
              onClick={() => (existing ? setReplacing(true) : build())}
              className="h-9 rounded-control border border-accent bg-accent px-3.5 text-sm font-medium text-white disabled:opacity-50"
            >
              {existing ? t("고른 조합으로 이력서 바꾸기", "Use this set in the résumé") : t("고른 조합으로 공고별 이력서 만들기", "Build a résumé from this set")}
            </button>
          </div>
          {selected.length === 0 ? (
            <p className="text-2xs text-ink-soft">{t("항목을 고르면 그 조합으로 공고별 이력서를 만들 수 있어요.", "Pick items to build a résumé from them.")}</p>
          ) : null}
          {shownMessage ? (
            <p role={shownMessage.alert ? "alert" : "status"} className={clsx("text-sm", shownMessage.alert ? "text-over" : "text-ink-soft")}>
              {shownMessage.text}
            </p>
          ) : null}
        </div>
      ) : null}

      {replacing && posting ? (
        <ConfirmationDialog
          title={t("공고별 이력서를 고른 조합으로 바꿀까요?", "Use this set in the résumé for this posting?")}
          description={t(
            `${posting.company} 이력서에 넣을 항목과 순서가 고른 ${selected.length}개로 바뀌어요. 공고별로 고친 문구와 AI 메모는 그대로 남아요.`,
            `The items and order in the ${posting.company} résumé become the ${selected.length} you picked. Your edited wording and AI notes stay.`,
          )}
          confirmLabel={t("바꾸기", "Replace")}
          onConfirm={build}
          onDismiss={() => setReplacing(false)}
        />
      ) : null}
    </section>
  );
}
