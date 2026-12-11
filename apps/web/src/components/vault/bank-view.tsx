"use client";

import Link from "next/link";
import clsx from "clsx";
import { LayoutGrid, Pencil, Plus, Search, Waypoints, X } from "lucide-react";
import { useMemo, useState } from "react";

import { ConfirmationDialog } from "@/components/confirmation-dialog";
import { useCopy } from "@/components/display-preferences";
import { Chip } from "@/components/ui";
import { postings } from "@/lib/mock-data";
import { pruneRefs } from "@/lib/resume-variants";
import { boardSections, searchCards, SECTION_LABEL, type SectionKey } from "@/lib/vault-board";
import { CARD_KIND_LABEL, completeness, LEVEL_LABEL, type BankCard, type VaultItem } from "@/lib/vault-items";
import { hitsByRef, matchPosting, postingTarget, type CardHit } from "@/lib/vault-match";
import { itemStore, variantStore } from "@/lib/vault-store";

import { ExperienceMap } from "./experience-map";
import { ItemForm } from "./item-form";
import { PostingSidebar } from "./posting-sidebar";

type Props = {
  items: VaultItem[];
  cards: BankCard[];
  postingId: string;
  addKind: string;
  editId: string;
  editable: boolean;
  name: string;
  onQuery: (next: Record<string, string | null>) => void;
};

const ADD: Record<Exclude<SectionKey, "experience">, { kind: "skill" | "trait" | "activity"; ko: string; en: string }> = {
  activity: { kind: "activity", ko: "활동 추가", en: "Add activity" },
  skill: { kind: "skill", ko: "기술 스택 추가", en: "Add skill" },
  trait: { kind: "trait", ko: "성격·강점 추가", en: "Add strength" },
};

const EMPTY: Record<SectionKey, [string, string]> = {
  experience: ["이력서에 적은 경력·프로젝트가 여기에 보여요.", "Career and project entries from your résumé appear here."],
  activity: ["동아리·수상·자격증 같은 활동을 추가해 보세요.", "Add clubs, awards, certificates and other activities."],
  skill: ["기술 스택을 추가하면 공고의 필수 기술과 바로 비교돼요.", "Add skills to compare them with each posting's required skills."],
  trait: ["성격·강점을 추가하면 공고의 인재상과 이어 볼 수 있어요.", "Add strengths to connect them with each posting's talent profile."],
};

export function BankView({ items, cards, postingId, addKind, editId, editable, name, onQuery }: Props) {
  const t = useCopy();
  const [layout, setLayout] = useState<"board" | "map">("board");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [pending, setPending] = useState<BankCard | null>(null);

  // 지워진 카드는 선택에서도 빠진다.
  const selected = picked.filter(ref => cards.some(card => card.ref === ref));
  const selectedCards = cards.filter(card => selected.includes(card.ref));
  const shown = useMemo(() => searchCards(cards, query), [cards, query]);
  const sections = boardSections(shown);
  const posting = postings.find(p => p.id === postingId);
  const hits = useMemo(
    () => (posting ? hitsByRef(matchPosting(postingTarget(posting), cards)) : new Map<string, CardHit[]>()),
    [posting, cards],
  );
  const editingItem = editId ? items.find(item => item.id === editId) ?? null : null;
  const formKind = editingItem ? editingItem.kind : addKind === "skill" || addKind === "trait" || addKind === "activity" ? addKind : null;
  const titleOf = (card: BankCard) => card.title.trim() || `${t("제목 없는", "Untitled")} ${t(CARD_KIND_LABEL[card.kind][0], CARD_KIND_LABEL[card.kind][1])}`;

  function toggle(ref: string) {
    setPicked(current => (current.includes(ref) ? current.filter(item => item !== ref) : [...current, ref]));
  }

  function remove(card: BankCard) {
    itemStore.change(current => current.filter(item => item.id !== card.id));
    const valid = new Set(cards.filter(c => c.ref !== card.ref).map(c => c.ref));
    variantStore.change(current => current.map(variant => pruneRefs(variant, valid)));
    setPicked(current => current.filter(ref => ref !== card.ref));
    setPending(null);
    onQuery({ add: null, edit: null });
  }

  return (
    <div className={clsx("grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]", selectedCards.length > 0 && "pb-20 lg:pb-0")}>
      <div className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative min-w-[12rem] flex-1">
            <span className="sr-only">{t("보관함 검색", "Search the library")}</span>
            <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
            <input
              type="search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder={t("제목·내용·태그로 찾기", "Search titles, text and tags")}
              className="h-11 w-full rounded-control border border-rule-strong bg-sheet pl-10 pr-3"
            />
          </label>
          <div role="group" aria-label={t("보는 방식", "Layout")} className="flex rounded-control border border-rule-strong bg-sheet p-0.5">
            {([["board", LayoutGrid, "보드", "Board"], ["map", Waypoints, "지도", "Map"]] as const).map(([key, Icon, ko, en]) => (
              <button
                key={key}
                type="button"
                aria-pressed={layout === key}
                onClick={() => setLayout(key)}
                className={clsx("inline-flex h-10 items-center gap-1.5 rounded-[6px] px-3.5 text-sm font-medium", layout === key ? "bg-ink text-white" : "text-ink-soft hover:text-ink")}
              >
                <Icon size={16} aria-hidden="true" />
                {t(ko, en)}
              </button>
            ))}
          </div>
        </div>

        <section aria-labelledby="tray-heading" className={clsx("flex flex-col gap-2.5 rounded-sheet border p-4", selectedCards.length ? "border-accent bg-accent-wash" : "border-dashed border-rule-strong")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="tray-heading" className="font-semibold" aria-live="polite">
              {selectedCards.length ? t(`고른 경험 ${selectedCards.length}개`, `${selectedCards.length} picked`) : t("고른 경험이 없어요", "Nothing picked yet")}
            </h2>
            {selectedCards.length ? (
              <button type="button" onClick={() => setPicked([])} className="h-8 rounded-control border border-rule-strong bg-sheet px-3 text-sm hover:border-ink">
                {t("모두 빼기", "Clear all")}
              </button>
            ) : null}
          </div>
          {selectedCards.length ? (
            <ul className="flex flex-wrap gap-2" aria-label={t("고른 경험", "Picked items")}>
              {selectedCards.map(card => (
                <li key={card.ref}>
                  <button
                    type="button"
                    onClick={() => toggle(card.ref)}
                    aria-label={`${t("빼기", "Remove")}: ${titleOf(card)}`}
                    className="inline-flex h-8 max-w-[14rem] items-center gap-1.5 rounded-full border border-accent bg-sheet pl-3 pr-2 text-sm font-medium text-ink hover:bg-accent hover:text-white"
                  >
                    <span className="truncate">{titleOf(card)}</span>
                    <X size={14} aria-hidden="true" className="shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-soft">
              {t("경험을 눌러 조합해 보세요. 오른쪽 ‘맞는 공고’가 고른 조합에 맞춰 바로 바뀌어요.", "Pick experiences to combine them. ‘Matching postings’ on the right updates for your set right away.")}
            </p>
          )}
        </section>

        {posting ? (
          <p className="flex flex-wrap items-center gap-2 text-sm text-ink">
            <Chip tone="mark">{t("공고 키워드", "Posting keyword")}</Chip>
            {t(`${posting.company} 공고가 찾는 내용이 들어 있는 경험에 표시했어요.`, `Marked on the experiences that cover what ${posting.company} is looking for.`)}
          </p>
        ) : null}

        {formKind && editable ? (
          <ItemForm
            key={`${formKind}-${editingItem?.id ?? "new"}`}
            kind={formKind}
            editing={editingItem}
            items={items}
            onDone={() => onQuery({ add: null, edit: null })}
            onDelete={editingItem ? () => setPending(cards.find(card => card.ref === `item:${editingItem.id}`) ?? null) : undefined}
          />
        ) : null}

        {cards.length === 0 ? (
          <div className="sheet flex flex-col gap-3 p-6 text-sm">
            <p className="font-semibold">{t("아직 보관함이 비어 있어요", "Your library is empty")}</p>
            <p className="text-ink-soft">
              {t(
                "이력서에 적은 경력·프로젝트는 여기에 자동으로 보여요. 이력서에 없는 기술 스택, 성격·강점, 동아리·수상 같은 활동을 직접 추가해 보세요.",
                "Career and project entries from your résumé appear here automatically. Add skills, strengths and activities that aren't on your résumé.",
              )}
            </p>
            <p className="text-ink-faint">{t("예: React · 자신 있음 / 끝까지 파고드는 끈기 / 교내 해커톤 우수상 (2025.05)", "e.g. React · Confident / Persistence / Hackathon award (2025.05)")}</p>
            <div>
              <Link href="/dashboard" className="underline underline-offset-4">{t("이력서 작성하기", "Write your résumé")}</Link>
            </div>
          </div>
        ) : null}

        {query.trim() && shown.length === 0 ? (
          <p role="status" className="text-sm text-ink-soft">{t(`‘${query.trim()}’에 맞는 항목이 없어요.`, `Nothing matches ‘${query.trim()}’.`)}</p>
        ) : null}

        {layout === "map" && cards.length > 0 ? (
          <>
            <ExperienceMap cards={shown} selected={selected} hits={hits} onToggle={toggle} />
            <AddButtons t={t} />
          </>
        ) : (
          <section aria-label={t("보관함 항목", "Library items")} className="flex flex-col gap-6">
            {sections.map(section => {
              const add = section.key === "experience" ? null : ADD[section.key];
              const hidden = Boolean(query.trim()) && section.cards.length === 0;
              if (hidden) return null;
              return (
                <section key={section.key} aria-labelledby={`section-${section.key}`} className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-2">
                    <h2 id={`section-${section.key}`} className="text-base font-semibold">
                      {t(SECTION_LABEL[section.key][0], SECTION_LABEL[section.key][1])}{" "}
                      <span className="font-normal text-ink-soft">{section.cards.length}</span>
                    </h2>
                    {add ? (
                      <Link id={`add-${add.kind}`} href={`/vault?add=${add.kind}`} scroll={false} className="inline-flex h-9 items-center gap-1 rounded-control border border-rule-strong bg-sheet px-3 text-sm font-medium hover:border-ink">
                        <Plus size={16} aria-hidden="true" />
                        {t(add.ko, add.en)}
                      </Link>
                    ) : (
                      <Link href="/dashboard" className="inline-flex h-9 items-center gap-1 rounded-control border border-rule-strong bg-sheet px-3 text-sm font-medium hover:border-ink">
                        <Pencil size={15} aria-hidden="true" />
                        {t("이력서에서 추가", "Add in résumé")}
                      </Link>
                    )}
                  </div>
                  {section.cards.length === 0 ? (
                    <p className="text-sm text-ink-soft">{t(EMPTY[section.key][0], EMPTY[section.key][1])}</p>
                  ) : section.key === "skill" ? (
                    <ul className="flex flex-wrap gap-2" aria-label={t(SECTION_LABEL.skill[0], SECTION_LABEL.skill[1])}>
                      {section.cards.map(card => {
                        const on = selected.includes(card.ref);
                        const hit = hits.has(card.ref);
                        return (
                          <li key={card.ref} className={clsx("flex items-center rounded-full border-[1.5px] text-sm", on ? "border-accent bg-accent-wash" : hit ? "border-accent bg-mark/60" : "border-rule-strong bg-sheet")}>
                            <label className="flex cursor-pointer items-center gap-2 py-1.5 pl-3 pr-1">
                              <input type="checkbox" checked={on} onChange={() => toggle(card.ref)} aria-label={`${t("선택", "Select")}: ${titleOf(card)}`} className="size-4 shrink-0 accent-[var(--color-accent)]" />
                              <span className="font-semibold text-ink">{titleOf(card)}</span>
                              {card.level ? <span className="text-ink-soft">{t(LEVEL_LABEL[card.level][0], LEVEL_LABEL[card.level][1])}</span> : null}
                            </label>
                            <Link href={`/vault?edit=${card.id}`} scroll={false} id={`edit-${card.id}`} aria-label={`${t("수정", "Edit")}: ${titleOf(card)}`} className="mr-1 inline-flex size-8 items-center justify-center rounded-full text-ink-soft hover:bg-desk hover:text-ink">
                              <Pencil size={14} aria-hidden="true" />
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <ul className="grid gap-3 sm:grid-cols-2" aria-label={t(SECTION_LABEL[section.key][0], SECTION_LABEL[section.key][1])}>
                      {section.cards.map(card => {
                        const on = selected.includes(card.ref);
                        const cardHits = hits.get(card.ref) ?? [];
                        const gaps = completeness(card);
                        const talentCount = cardHits.filter(hit => hit.group === "talent").length;
                        const meta = [card.subtitle, card.period].filter(Boolean).join(" · ");
                        return (
                          <li key={card.ref} className={clsx("flex flex-col gap-2 rounded-sheet border-[1.5px] p-3.5", on ? "border-accent bg-accent-wash" : cardHits.length ? "border-accent bg-sheet" : "border-rule bg-sheet")}>
                            <label className="flex cursor-pointer gap-3">
                              <input type="checkbox" id={`select-${card.ref}`} checked={on} onChange={() => toggle(card.ref)} aria-label={`${t("선택", "Select")}: ${titleOf(card)}`} className="mt-1 size-[1.125rem] shrink-0 accent-[var(--color-accent)]" />
                              <span className="flex min-w-0 flex-1 flex-col gap-1">
                                <span className="font-semibold leading-snug text-ink">{titleOf(card)}</span>
                                {meta ? <span className="text-sm text-ink-soft">{meta}</span> : null}
                                {card.text.trim() ? <span className="line-clamp-2 font-serif text-sm leading-relaxed text-ink">{card.text}</span> : null}
                              </span>
                            </label>
                            {cardHits.length || card.tags.length || card.source === "resume" ? (
                              <div className="flex flex-wrap gap-1.5 pl-[1.875rem]">
                                {card.source === "resume" ? <Chip>{t("이력서", "Résumé")}</Chip> : null}
                                {cardHits.filter(hit => hit.group !== "talent").map(hit => <Chip key={`${hit.group}-${hit.term}`} tone="mark">{hit.term}</Chip>)}
                                {talentCount ? (
                                  <span title={cardHits.filter(hit => hit.group === "talent").map(hit => hit.term).join(" · ")}>
                                    <Chip tone="mark">{t(`인재상 ${talentCount}개`, `Talent ×${talentCount}`)}</Chip>
                                  </span>
                                ) : null}
                                {card.tags.map(tag => <Chip key={tag}>{tag}</Chip>)}
                              </div>
                            ) : null}
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-[1.875rem] text-sm">
                              {card.source === "bank" ? (
                                <Link href={`/vault?edit=${card.id}`} scroll={false} id={`edit-${card.id}`} className="font-medium text-accent hover:underline">
                                  {t("수정", "Edit")}
                                </Link>
                              ) : (
                                <Link href={`/dashboard#entry-${card.id}`} className="font-medium text-accent hover:underline">
                                  {t("이력서에서 수정", "Edit in résumé")}
                                </Link>
                              )}
                              {gaps.length ? (
                                <span className="text-ink-soft" title={gaps.map(gap => t(gap.ko, gap.en)).join(" · ")}>
                                  {t(`보완할 점 ${gaps.length}개`, `${gaps.length} to strengthen`)}
                                </span>
                              ) : null}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              );
            })}
          </section>
        )}
      </div>

      <PostingSidebar
        postings={postings}
        selected={selectedCards}
        allCards={cards}
        postingId={postingId}
        name={name}
        onPosting={id => onQuery({ posting: id || null })}
        onPick={refs => setPicked(refs)}
      />

      {selectedCards.length > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-rule bg-sheet p-3 lg:hidden">
          <button
            type="button"
            onClick={() => {
              document.getElementById("posting-sidebar")?.scrollIntoView({ block: "start" });
              document.getElementById("postings-heading")?.focus();
            }}
            className="h-11 w-full rounded-full bg-ink text-sm font-semibold text-white"
          >
            {t(`${selectedCards.length}개 선택됨 · 맞는 공고 보기`, `${selectedCards.length} picked · See matching postings`)}
          </button>
        </div>
      ) : null}

      {pending ? (
        <ConfirmationDialog
          title={t("이 항목을 삭제할까요?", "Delete this item?")}
          description={t(`‘${pending.title}’을 보관함에서 삭제해요. 공고별 이력서에서도 빠져요.`, `‘${pending.title}’ will be removed from your library and from résumés by posting.`)}
          confirmLabel={t("삭제", "Delete")}
          destructive
          fallbackFocusId={`add-${pending.kind}`}
          onConfirm={() => remove(pending)}
          onDismiss={() => setPending(null)}
        />
      ) : null}
    </div>
  );
}

/** 지도에서는 칸 머리가 없으니 추가 버튼을 한 줄로 둔다. */
function AddButtons({ t }: { t: (ko: string, en: string) => string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {(["activity", "skill", "trait"] as const).map(key => (
        <Link key={key} id={`add-${ADD[key].kind}`} href={`/vault?add=${ADD[key].kind}`} scroll={false} className="inline-flex h-9 items-center gap-1 rounded-control border border-rule-strong bg-sheet px-3 text-sm font-medium hover:border-ink">
          <Plus size={16} aria-hidden="true" />
          {t(ADD[key].ko, ADD[key].en)}
        </Link>
      ))}
    </div>
  );
}
