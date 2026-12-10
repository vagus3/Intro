"use client";

import clsx from "clsx";
import { Network, PanelRightClose, PanelRightOpen, Search } from "lucide-react";
import { useMemo, useState } from "react";

import { ConfirmationDialog } from "@/components/confirmation-dialog";
import { useCopy } from "@/components/display-preferences";
import { Button, LinkButton } from "@/components/ui";
import { postings } from "@/lib/mock-data";
import { pruneRefs } from "@/lib/resume-variants";
import { searchCards } from "@/lib/vault-board";
import type { BankCard, VaultItem } from "@/lib/vault-items";
import { hitsByRef, matchPosting, postingTarget, suggestRefs, type CardHit } from "@/lib/vault-match";
import { useStoredFlag } from "@/lib/use-stored-flag";
import { itemStore, variantStore } from "@/lib/vault-store";

import { BoardView } from "./board-view";
import { ItemForm } from "./item-form";
import { MatchingPostings } from "./matching-postings";
import { RecommendPanel } from "./recommend-panel";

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

const NO_HITS: ReadonlyMap<string, CardHit[]> = new Map();
const NO_REFS: ReadonlySet<string> = new Set();

export function BankView({ items, cards, postingId, addKind, editId, editable, name, onQuery }: Props) {
  const t = useCopy();
  const [query, setQuery] = useState("");
  // 오른쪽 '공고와 맞춰 보기' 사이드바: 닫을 수 있고(이 브라우저에 기억), 공고를 검색할 수 있다
  const [sidebarOpen, setSidebarOpen] = useStoredFlag("intro.vault.postings.open", true);
  const [postingQuery, setPostingQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState<BankCard | null>(null);

  const visible = useMemo(() => searchCards(cards, query), [cards, query]);
  const selectedCards = useMemo(() => cards.filter(card => selected.includes(card.ref)), [cards, selected]);
  const posting = postings.find(entry => entry.id === postingId);
  const target = useMemo(() => (posting ? postingTarget(posting) : null), [posting]);
  // 공고를 고르면 보관함 전체에서 어느 카드가 어떤 공고 용어를 채우는지, 어떤 카드를 담으면 좋은지 표시한다.
  const hits = useMemo(() => (target ? hitsByRef(matchPosting(target, cards)) : NO_HITS), [target, cards]);
  const suggested = useMemo(() => (target ? new Set(suggestRefs(target, cards)) : NO_REFS), [target, cards]);
  const editingItem = editId ? items.find(item => item.id === editId) ?? null : null;
  const formKind = editingItem ? editingItem.kind : addKind === "skill" || addKind === "trait" || addKind === "activity" ? addKind : null;
  const searching = query.trim().length > 0;
  const hiddenPicked = selectedCards.filter(card => !visible.includes(card)).length;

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

  function showPostings() {
    setSidebarOpen(true);
    requestAnimationFrame(() => {
      const heading = document.getElementById("matching-heading");
      heading?.scrollIntoView({ block: "start" });
      heading?.focus();
    });
  }

  return (
    <div className={clsx("grid gap-6", sidebarOpen && "lg:grid-cols-[minmax(0,1fr)_360px]", selectedCards.length > 0 && "pb-20 lg:pb-0")}>
      <div className="flex min-w-0 flex-col gap-5">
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
              <LinkButton href="/dashboard" size="sm">{t("이력서 작성하기", "Write your résumé")}</LinkButton>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-[14rem] flex-1">
                <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
                <label htmlFor="vault-search" className="sr-only">
                  {t("보관함 검색", "Search library")}
                </label>
                <input
                  id="vault-search"
                  type="search"
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                  placeholder={t("기술·활동·태그로 찾기", "Find by skill, activity or tag")}
                  className="h-10 w-full rounded-control border border-rule-strong bg-sheet pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint focus:border-ink"
                />
              </div>
              <LinkButton href="/vault/graph">
                <Network size={16} aria-hidden="true" />
                {t("그래프로 보기", "Open graph")}
              </LinkButton>
              {!sidebarOpen && (
                <Button aria-expanded={false} aria-controls="posting-sidebar" onClick={() => setSidebarOpen(true)}>
                  <PanelRightOpen size={16} aria-hidden="true" />
                  {t("공고 패널 열기", "Show postings")}
                </Button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <p role="status" className="text-ink-soft">
                {searching ? t(`${visible.length}개 찾음`, `${visible.length} found`) : t(`항목 ${cards.length}개`, `${cards.length} items`)}
                {selectedCards.length ? t(` · ${selectedCards.length}개 고름`, ` · ${selectedCards.length} picked`) : ""}
                {hiddenPicked ? t(`(검색에 가려진 ${hiddenPicked}개 포함)`, ` (${hiddenPicked} hidden by search)`) : ""}
              </p>
              <Button size="sm" onClick={() => setSelected(current => [...new Set([...current, ...visible.map(c => c.ref)])])}>
                {t("보이는 항목 모두 선택", "Select all shown")}
              </Button>
              <Button size="sm" variant="quiet" onClick={() => setSelected([])} disabled={selected.length === 0}>
                {t("선택 해제", "Clear")}
              </Button>
            </div>

            <BoardView
              cards={visible}
              items={items}
              selected={selected}
              onToggle={toggle}
              onDelete={setPending}
              hits={hits}
              suggested={suggested}
              searching={searching}
            />
          </>
        )}
      </div>

      {sidebarOpen ? (
      <aside
        id="posting-sidebar"
        aria-label={t("공고와 맞춰 보기", "Compare with postings")}
        className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:self-start lg:overflow-y-auto lg:pb-2"
      >
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
            <label htmlFor="posting-search" className="sr-only">{t("공고 검색", "Search postings")}</label>
            <input
              id="posting-search"
              type="search"
              value={postingQuery}
              onChange={event => setPostingQuery(event.target.value)}
              placeholder={t("회사·직무·기술로 공고 찾기", "Find postings by company, role or skill")}
              className="h-10 w-full rounded-control border border-rule-strong bg-sheet pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint focus:border-ink"
            />
          </div>
          <Button
            variant="quiet"
            size="icon"
            aria-label={t("공고 패널 닫기", "Hide postings")}
            aria-expanded
            aria-controls="posting-sidebar"
            onClick={() => setSidebarOpen(false)}
          >
            <PanelRightClose size={18} aria-hidden="true" />
          </Button>
        </div>
        <MatchingPostings
          query={postingQuery}
          cards={cards}
          selected={selectedCards}
          postingId={postingId}
          postingOptions={postings}
          editable={editable}
          onPosting={id => onQuery({ posting: id || null })}
          onSelect={setSelected}
        />
        <RecommendPanel
          selected={selectedCards}
          allCards={cards}
          postingId={postingId}
          name={name}
          onPosting={id => onQuery({ posting: id || null })}
          postingOptions={postings}
        />
      </aside>
      ) : null}

      {selectedCards.length > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-rule bg-sheet p-3 lg:hidden">
          <button
            type="button"
            onClick={showPostings}
            className="h-11 w-full rounded-full bg-ink text-sm font-semibold text-white"
          >
            {t(`${selectedCards.length}개 고름 · 맞는 공고 보기`, `${selectedCards.length} picked · See matching postings`)}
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
