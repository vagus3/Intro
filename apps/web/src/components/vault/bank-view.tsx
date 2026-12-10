"use client";

import Link from "next/link";
import clsx from "clsx";
import { useState } from "react";

import { ConfirmationDialog } from "@/components/confirmation-dialog";
import { useCopy } from "@/components/display-preferences";
import { Chip, LinkButton } from "@/components/ui";
import { postings } from "@/lib/mock-data";
import { pruneRefs } from "@/lib/resume-variants";
import { CARD_KIND_LABEL, completeness, LEVEL_LABEL, type BankCard, type VaultItem } from "@/lib/vault-items";
import { itemStore, variantStore } from "@/lib/vault-store";

import { ItemForm } from "./item-form";
import { RecommendPanel } from "./recommend-panel";

type Filter = "all" | "resume" | "skill" | "trait" | "activity";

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

export function BankView({ items, cards, postingId, addKind, editId, editable, name, onQuery }: Props) {
  const t = useCopy();
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState<BankCard | null>(null);

  const visible = cards.filter(card => {
    if (filter === "all") return true;
    if (filter === "resume") return card.source === "resume";
    return card.kind === filter;
  });
  const count = (kind: Filter) => (kind === "all" ? cards.length : kind === "resume" ? cards.filter(c => c.source === "resume").length : cards.filter(c => c.kind === kind).length);
  const selectedCards = cards.filter(card => selected.includes(card.ref));
  const editingItem = editId ? items.find(item => item.id === editId) ?? null : null;
  const formKind = editingItem ? editingItem.kind : addKind === "skill" || addKind === "trait" || addKind === "activity" ? addKind : null;
  const filters: Array<[Filter, string, string]> = [
    ["all", "전체", "All"],
    ["resume", "이력서 경력·프로젝트", "From résumé"],
    ["skill", "기술 스택", "Skills"],
    ["trait", "성격·강점", "Strengths"],
    ["activity", "활동", "Activities"],
  ];

  function toggle(ref: string) {
    setSelected(current => (current.includes(ref) ? current.filter(item => item !== ref) : [...current, ref]));
  }

  function remove(card: BankCard) {
    const id = card.id;
    itemStore.change(current => current.filter(item => item.id !== id));
    const valid = new Set(cards.filter(c => c.ref !== card.ref).map(c => c.ref));
    variantStore.change(current => current.map(variant => pruneRefs(variant, valid)));
    setSelected(current => current.filter(ref => ref !== card.ref));
    setPending(null);
  }

  const subtitleOf = (card: BankCard) => (card.kind === "skill" ? (card.level ? t(LEVEL_LABEL[card.level][0], LEVEL_LABEL[card.level][1]) : "") : card.subtitle);

  return (
    <div className={clsx("grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]", selectedCards.length > 0 && "pb-20 lg:pb-0")}>
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <LinkButton id="add-skill" href="/vault?add=skill" scroll={false} variant="secondary">
          {t("기술 스택 추가", "Add skill")}
        </LinkButton>
        <LinkButton id="add-trait" href="/vault?add=trait" scroll={false} variant="secondary">
          {t("성격·강점 추가", "Add strength")}
        </LinkButton>
        <LinkButton id="add-activity" href="/vault?add=activity" scroll={false} variant="secondary">
          {t("활동 추가", "Add activity")}
        </LinkButton>
      </div>

      <div role="group" aria-label={t("종류로 거르기", "Filter by kind")} className="flex flex-wrap gap-2">
        {filters.map(([key, ko, en]) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
            className={clsx("h-8 rounded-full border px-3 text-sm", filter === key ? "border-ink bg-ink text-white" : "border-rule bg-sheet text-ink-soft")}
          >
            {t(ko, en)} {count(key)}
          </button>
        ))}
        <button type="button" onClick={() => setSelected(visible.map(c => c.ref))} className="h-8 px-2 text-sm underline underline-offset-4">
          {t("보이는 항목 모두 선택", "Select all shown")}
        </button>
        <button type="button" onClick={() => setSelected([])} className="h-8 px-2 text-sm underline underline-offset-4">
          {t("선택 해제", "Clear")}
        </button>
      </div>

      {formKind && editable ? (
        <ItemForm
          key={`${formKind}-${editingItem?.id ?? "new"}`}
          kind={formKind}
          editing={editingItem}
          items={items}
          onDone={() => onQuery({ add: null, edit: null })}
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
      ) : visible.length === 0 ? (
        <p className="text-sm text-ink-soft">{t("이 종류의 항목이 아직 없어요.", "No items of this kind yet.")}</p>
      ) : (
        <ul aria-label={t("보관함 항목", "Library items")} className="grid gap-3">
          {visible.map(card => {
            const gaps = completeness(card);
            const isItem = card.source === "bank";
            const item = isItem ? items.find(i => i.id === card.id) : undefined;
            const title = card.title.trim() || `${t("제목 없는", "Untitled")} ${t(CARD_KIND_LABEL[card.kind][0], CARD_KIND_LABEL[card.kind][1])}`;
            return (
              <li key={card.ref} className="sheet flex gap-3 p-4">
                <input
                  type="checkbox"
                  id={`select-${card.ref}`}
                  checked={selected.includes(card.ref)}
                  onChange={() => toggle(card.ref)}
                  aria-label={`${t("선택", "Select")}: ${title}`}
                  className="mt-1 size-4 shrink-0"
                />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-2xs text-ink-soft">
                    <Chip>{t(CARD_KIND_LABEL[card.kind][0], CARD_KIND_LABEL[card.kind][1])}</Chip>
                    {card.source === "resume" ? <Chip>{t("이력서", "Résumé")}</Chip> : null}
                    {card.period ? <span>{card.period}</span> : null}
                  </div>
                  <p className="font-semibold text-ink">{title}</p>
                  {subtitleOf(card) ? <p className="text-sm text-ink-soft">{subtitleOf(card)}</p> : null}
                  {card.text ? <p className="prose-writing line-clamp-2 font-serif text-sm text-ink">{card.text}</p> : null}
                  {card.tags.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {card.tags.map(tag => <Chip key={tag}>{tag}</Chip>)}
                    </div>
                  ) : null}
                  {gaps.length ? (
                    <ul className="flex flex-wrap gap-1.5 text-2xs text-ink-soft" aria-label={t("빠진 정보", "Missing details")}>
                      {gaps.map(gap => <li key={gap.code}>· {t(gap.ko, gap.en)}</li>)}
                    </ul>
                  ) : null}
                  <div className="flex flex-wrap gap-3 text-sm">
                    {isItem && item ? (
                      <>
                        <Link href={`/vault?edit=${item.id}`} scroll={false} id={`edit-${item.id}`} className="underline underline-offset-4">
                          {t("수정", "Edit")}
                        </Link>
                        <button type="button" id={`delete-${item.id}`} onClick={() => setPending(card)} className="underline underline-offset-4">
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
              </li>
            );
          })}
        </ul>
      )}

    </div>

      <RecommendPanel
        selected={selectedCards}
        allCards={cards}
        postingId={postingId}
        name={name}
        onPosting={id => onQuery({ posting: id || null })}
        postingOptions={postings}
      />

      {selectedCards.length > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-rule bg-sheet p-3 lg:hidden">
          <button
            type="button"
            onClick={() => {
              document.getElementById("recommend-panel")?.scrollIntoView({ block: "start" });
              document.getElementById("recommend-heading")?.focus();
            }}
            className="h-11 w-full rounded-full bg-ink text-sm font-semibold text-white"
          >
            {t(`${selectedCards.length}개 선택됨 · 추천 받기`, `${selectedCards.length} selected · Get advice`)}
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
