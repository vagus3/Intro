"use client";

import Link from "next/link";
import clsx from "clsx";
import { Check } from "lucide-react";

import { useCopy } from "@/components/display-preferences";
import { Chip } from "@/components/ui";
import { boardSections, SECTION_LABEL, type SectionKey } from "@/lib/vault-board";
import { CARD_KIND_LABEL, completeness, LEVEL_LABEL, type BankCard, type VaultItem } from "@/lib/vault-items";
import type { CardHit, TermGroup } from "@/lib/vault-match";

const GROUP_LABEL: Record<TermGroup, [string, string]> = {
  required: ["필수", "Required"],
  preferred: ["우대", "Preferred"],
  talent: ["인재상", "Talent"],
};

/** 보드와 지도가 같은 말로 카드를 부르게 하는 도우미. */
export function useCardLabels() {
  const t = useCopy();
  return {
    titleOf: (card: BankCard) => card.title.trim() || `${t("제목 없는", "Untitled")} ${t(...CARD_KIND_LABEL[card.kind])}`,
    kindOf: (card: BankCard) => t(...CARD_KIND_LABEL[card.kind]),
    subtitleOf: (card: BankCard) => (card.kind === "skill" ? (card.level ? t(...LEVEL_LABEL[card.level]) : "") : card.subtitle),
  };
}

/** 이 카드가 채우는 공고 용어. 형광펜은 공고 키워드에만 쓴다. */
export function HitChips({ hits }: { hits: CardHit[] | undefined }) {
  const t = useCopy();
  if (!hits?.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={t("이 공고에서 채우는 것", "Covers on this posting")}>
      {hits.map(hit => (
        <li key={`${hit.group}-${hit.term}`} className="max-w-full" title={hit.term}>
          <Chip tone="mark">
            <Check size={12} aria-hidden="true" />
            <span className="truncate">
              {t(...GROUP_LABEL[hit.group])} · {hit.term}
            </span>
          </Chip>
        </li>
      ))}
    </ul>
  );
}

type Props = {
  cards: BankCard[];
  items: VaultItem[];
  selected: string[];
  onToggle: (ref: string) => void;
  onDelete: (card: BankCard) => void;
  hits: ReadonlyMap<string, CardHit[]>;
  suggested: ReadonlySet<string>;
  searching: boolean;
};

/** 직접 추가하는 칸. 경력·프로젝트는 이력서에서 온다. */
const ADD_KIND: Partial<Record<SectionKey, "skill" | "trait" | "activity">> = { activity: "activity", skill: "skill", trait: "trait" };

/** 종류별 네 칸. 지도와 같은 자리(왼쪽 위 경력·프로젝트, 오른쪽 위 활동, 아래 기술 스택·성격·강점)에 놓는다. */
export function BoardView({ cards, items, selected, onToggle, onDelete, hits, suggested, searching }: Props) {
  const t = useCopy();
  const labels = useCardLabels();

  return (
    <div role="region" aria-label={t("보관함 항목", "Library items")} className="grid items-start gap-4 md:grid-cols-2">
      {boardSections(cards).map(section => {
        const headingId = `board-${section.key}`;
        const addKind = ADD_KIND[section.key];
        return (
          <section key={section.key} aria-labelledby={headingId} className="sheet flex min-w-0 flex-col gap-3 p-4">
            <h3 id={headingId} className="flex items-baseline justify-between gap-2 text-sm font-semibold">
              {t(...SECTION_LABEL[section.key])}
              <span className="font-normal text-ink-faint">{section.cards.length}</span>
            </h3>
            {section.cards.length === 0 ? (
              <p className="text-sm text-ink-soft">
                {searching ? (
                  t("검색어와 맞는 항목이 없어요.", "Nothing here matches your search.")
                ) : addKind ? (
                  t("아직 없어요. 위의 추가 버튼으로 넣을 수 있어요.", "Nothing yet. Use the add buttons above.")
                ) : (
                  <>
                    {t("이력서에 적은 경력·프로젝트가 여기에 보여요.", "Career and projects from your résumé show up here.")}{" "}
                    <Link href="/dashboard" className="underline underline-offset-4">{t("이력서 작성하기", "Write your résumé")}</Link>
                  </>
                )}
              </p>
            ) : (
              <ul aria-labelledby={headingId} className="flex flex-col gap-2">
                {section.cards.map(card => {
                  const title = labels.titleOf(card);
                  const subtitle = labels.subtitleOf(card);
                  const isSelected = selected.includes(card.ref);
                  const isSuggested = suggested.has(card.ref);
                  const gaps = completeness(card);
                  const item = card.source === "bank" ? items.find(entry => entry.id === card.id) : undefined;
                  return (
                    <li
                      key={card.ref}
                      className={clsx(
                        "flex gap-3 rounded-control border p-3 transition-colors",
                        isSelected ? "border-accent bg-accent-wash/60" : "border-rule bg-sheet",
                      )}
                    >
                      <input
                        type="checkbox"
                        id={`select-${card.ref}`}
                        checked={isSelected}
                        onChange={() => onToggle(card.ref)}
                        aria-label={`${t("선택", "Select")}: ${title}`}
                        className="mt-1 size-4 shrink-0 accent-[var(--color-accent)]"
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="min-w-0 font-semibold text-ink">{title}</p>
                          {isSuggested ? <Chip tone="accent">{t("이 공고에 추천", "Suggested")}</Chip> : null}
                        </div>
                        {section.key === "experience" || card.source === "resume" || subtitle || card.period ? (
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-2xs text-ink-soft">
                            {section.key === "experience" ? <Chip>{labels.kindOf(card)}</Chip> : null}
                            {card.source === "resume" ? <Chip>{t("이력서", "Résumé")}</Chip> : null}
                            {subtitle ? <span className="text-sm">{subtitle}</span> : null}
                            {card.period ? <span>{card.period}</span> : null}
                          </div>
                        ) : null}
                        {card.text ? <p className="prose-writing line-clamp-2 font-serif text-sm text-ink">{card.text}</p> : null}
                        {card.tags.length ? (
                          <div className="flex flex-wrap gap-1.5">
                            {card.tags.map(tag => <Chip key={tag}>#{tag}</Chip>)}
                          </div>
                        ) : null}
                        <HitChips hits={hits.get(card.ref)} />
                        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
                          {gaps.length ? (
                            <ul className="flex flex-wrap gap-x-2 gap-y-0.5 text-2xs text-ink-soft" aria-label={t("빠진 정보", "Missing details")}>
                              {gaps.map(gap => <li key={gap.code}>· {t(gap.ko, gap.en)}</li>)}
                            </ul>
                          ) : (
                            <span />
                          )}
                          <div className="flex flex-wrap gap-3 text-sm">
                            {item ? (
                              <>
                                <Link href={`/vault?edit=${item.id}`} scroll={false} id={`edit-${item.id}`} className="underline underline-offset-4">
                                  {t("수정", "Edit")}
                                </Link>
                                <button type="button" id={`delete-${item.id}`} onClick={() => onDelete(card)} className="underline underline-offset-4">
                                  {t("삭제", "Delete")}
                                </button>
                              </>
                            ) : (
                              <Link href={`/dashboard#entry-${card.id}`} className="underline underline-offset-4">
                                {t("이력서에서 수정", "Edit in résumé")}
                              </Link>
                            )}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
