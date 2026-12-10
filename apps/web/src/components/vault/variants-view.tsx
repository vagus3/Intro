"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { ConfirmationDialog } from "@/components/confirmation-dialog";
import { useCopy } from "@/components/display-preferences";
import { AiMark, Chip } from "@/components/ui";
import type { ResumeRecord } from "@/lib/experiences";
import { postings } from "@/lib/mock-data";
import { sortByDeadline } from "@/lib/posting-list";
import { createVariant, materialize, moveRef, pruneRefs, tailoredText, type ResumeVariant } from "@/lib/resume-variants";
import { CARD_KIND_LABEL, LIMITS, type BankCard } from "@/lib/vault-items";
import { postingTarget } from "@/lib/vault-match";
import { useVariantsSnapshot, variantStore } from "@/lib/vault-store";

import { MatchSummary } from "./match-summary";

type Props = {
  cards: BankCard[];
  record: ResumeRecord;
  postingId: string;
  editable: boolean;
  onQuery: (next: Record<string, string | null>) => void;
};

export function VariantsView({ cards, record, postingId, editable, onQuery }: Props) {
  const variants = useVariantsSnapshot().value;
  if (!postingId) {
    return <VariantList cards={cards} variants={variants} editable={editable} onOpen={id => onQuery({ posting: id })} />;
  }
  return <VariantEditor cards={cards} record={record} postingId={postingId} variants={variants} editable={editable} onBack={() => onQuery({ posting: null })} />;
}

function VariantList({ cards, variants, editable, onOpen }: { cards: BankCard[]; variants: ResumeVariant[]; editable: boolean; onOpen: (id: string) => void }) {
  const t = useCopy();
  const [pending, setPending] = useState<string | null>(null);
  const known = sortByDeadline(postings);
  const knownIds = new Set(known.map(p => p.id));
  const orphans = variants.filter(v => !knownIds.has(v.posting));
  const full = variants.length >= LIMITS.variants;

  function create(id: string) {
    const posting = known.find(p => p.id === id);
    if (!posting) return;
    const now = new Date().toISOString();
    variantStore.change(current => [...current, createVariant({ id: posting.id, company: posting.company, role: posting.role }, cards, now, crypto.randomUUID())]);
    onOpen(id);
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-ink-soft">
        {t("기본 이력서는 그대로 두고, 공고마다 넣을 항목과 순서, 자기소개·성과 문구만 따로 저장해요.", "Your base résumé stays as it is. For each posting, keep the items, their order, and your introduction or result wording separately.")}
      </p>
      {full ? <p role="status" className="text-sm text-over">{t("공고별 이력서는 30개까지 만들 수 있어요.", "You can keep up to 30 résumés by posting.")}</p> : null}
      <ul className="grid gap-3" aria-label={t("공고별 이력서 목록", "Résumés by posting")}>
        {known.map(posting => {
          const variant = variants.find(v => v.posting === posting.id);
          return (
            <li key={posting.id} className="sheet flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex flex-col gap-1">
                <p className="font-semibold">{posting.company} · {posting.role}</p>
                <p className="text-sm text-ink-soft">
                  {variant ? t(`항목 ${variant.order.length}개 · ${updatedLabel(variant.updated)} 수정`, `${variant.order.length} items · updated ${updatedLabel(variant.updated)}`) : t("아직 없어요", "Not made yet")}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {variant ? (
                  <>
                    <button type="button" onClick={() => onOpen(posting.id)} className="h-9 rounded-full border border-rule px-4 text-sm">{t("열기", "Open")}</button>
                    <button type="button" onClick={() => setPending(variant.id)} className="h-9 rounded-full px-3 text-sm underline underline-offset-4">{t("삭제", "Delete")}</button>
                  </>
                ) : (
                  <button type="button" disabled={!editable || full} onClick={() => create(posting.id)} className="h-9 rounded-full bg-ink px-4 text-sm text-white disabled:opacity-40">
                    {t("만들기", "Create")}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {orphans.length ? (
        <section aria-labelledby="orphan-heading" className="flex flex-col gap-3">
          <h2 id="orphan-heading" className="font-semibold">{t("공고를 찾을 수 없는 이력서", "Résumés for postings that aren't listed")}</h2>
          <ul className="grid gap-3">
            {orphans.map(variant => (
              <li key={variant.id} className="sheet flex items-center justify-between gap-3 p-4 text-sm">
                <span>{variant.company || variant.posting}</span>
                <button type="button" onClick={() => setPending(variant.id)} className="underline underline-offset-4">{t("삭제", "Delete")}</button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {pending ? (
        <ConfirmationDialog
          title={t("공고별 이력서를 삭제할까요?", "Delete this résumé for a posting?")}
          description={t("기본 이력서와 보관함 항목은 그대로 남아요.", "Your base résumé and library items stay as they are.")}
          confirmLabel={t("삭제", "Delete")}
          destructive
          onConfirm={() => {
            variantStore.change(current => current.filter(v => v.id !== pending));
            setPending(null);
          }}
          onDismiss={() => setPending(null)}
        />
      ) : null}
    </div>
  );
}

function updatedLabel(iso: string): string {
  const match = /^\d{4}-(\d{2})-(\d{2})/.exec(iso);
  return match ? `${Number(match[1])}월 ${Number(match[2])}일` : "";
}

function VariantEditor({ cards, record, postingId, variants, editable, onBack }: { cards: BankCard[]; record: ResumeRecord; postingId: string; variants: ResumeVariant[]; editable: boolean; onBack: () => void }) {
  const t = useCopy();
  const [announce, setAnnounce] = useState("");
  const [copied, setCopied] = useState("");
  const posting = postings.find(p => p.id === postingId);
  const variant = variants.find(v => v.posting === postingId);

  if (!posting) {
    return (
      <div className="sheet flex flex-col gap-3 p-6 text-sm">
        <p>{t("공고를 찾을 수 없어요.", "Posting not found.")}</p>
        <button type="button" onClick={onBack} className="w-fit underline underline-offset-4">{t("공고별 이력서 목록", "Back to résumés by posting")}</button>
      </div>
    );
  }
  if (!variant) {
    return (
      <div className="sheet flex flex-col gap-3 p-6 text-sm">
        <p>{t("아직 이 공고용 이력서가 없어요.", "No résumé for this posting yet.")}</p>
        <button
          type="button"
          disabled={!editable}
          onClick={() => variantStore.change(current => [...current, createVariant({ id: posting.id, company: posting.company, role: posting.role }, cards, new Date().toISOString(), crypto.randomUUID())])}
          className="h-9 w-fit rounded-full bg-ink px-4 text-white disabled:opacity-40"
        >
          {t("만들기", "Create")}
        </button>
      </div>
    );
  }

  const id = variant.id;
  const order = variant.order;
  const valid = new Set(cards.map(c => c.ref));
  const cardOf = (ref: string) => cards.find(c => c.ref === ref);
  const missing = variant.order.filter(ref => !valid.has(ref));
  const addable = cards.filter(card => !variant.order.includes(card.ref));
  const base = { body: record.profile.body ?? "", motivation: record.profile.motivation ?? "" };

  function update(patch: Partial<ResumeVariant>) {
    const now = new Date().toISOString();
    variantStore.change(current => current.map(v => (v.id === id ? { ...v, ...patch, updated: now } : v)));
  }

  function move(ref: string, delta: -1 | 1) {
    const next = moveRef(order, ref, delta);
    update({ order: next });
    const index = next.indexOf(ref);
    setAnnounce(t(`‘${cardOf(ref)?.title ?? ""}’을 ${index + 1}번째로 옮겼어요.`, `Moved ${cardOf(ref)?.title ?? ""} to position ${index + 1}.`));
    requestAnimationFrame(() => document.getElementById(`${delta < 0 ? "up" : "down"}-${ref}`)?.focus());
  }

  const materialized = materialize(variant, cards, base);
  const sections = materialized.sections;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <button type="button" onClick={onBack} className="w-fit text-sm underline underline-offset-4">{t("← 공고별 이력서 목록", "← Résumés by posting")}</button>
          <h2 className="text-lg font-semibold">{t(`${posting.company} 지원용 이력서`, `Résumé for ${posting.company}`)}</h2>
          <div className="flex flex-wrap gap-4 text-sm">
            <Link href={`/applications/${posting.id}`} className="underline underline-offset-4">{t("작성실 열기", "Open the workspace")}</Link>
            <Link href={`/vault?posting=${posting.id}`} scroll={false} className="underline underline-offset-4">{t("보관함에서 골라 AI 추천 받기", "Pick items from the library for AI advice")}</Link>
          </div>
        </div>

        {missing.length ? (
          <div role="alert" className="sheet flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <span>{t(`삭제된 항목 ${missing.length}개는 빠졌어요.`, `${missing.length} removed items are no longer included.`)}</span>
            <button type="button" onClick={() => variantStore.change(current => current.map(v => (v.id === id ? pruneRefs(v, valid) : v)))} className="underline underline-offset-4">
              {t("정리하기", "Clean up")}
            </button>
          </div>
        ) : null}

        <section aria-labelledby="order-heading" className="flex flex-col gap-3">
          <h3 id="order-heading" className="font-semibold">{t("넣을 항목과 순서", "Items and order")}</h3>
          <p role="status" className="sr-only">{announce}</p>
          {variant.order.length === 0 ? <p className="text-sm text-ink-soft">{t("넣은 항목이 없어요. 아래에서 추가하세요.", "No items yet. Add some below.")}</p> : null}
          <ol className="flex flex-col gap-2">
            {variant.order.map((ref, index) => {
              const card = cardOf(ref);
              if (!card) return null;
              const tip = variant.tips[ref];
              return (
                <li key={ref} className="sheet flex flex-col gap-2 p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-ink-soft">{index + 1}.</span>
                    <Chip>{t(CARD_KIND_LABEL[card.kind][0], CARD_KIND_LABEL[card.kind][1])}</Chip>
                    <span className="font-semibold">{card.title || t("제목 없는 항목", "Untitled item")}</span>
                    {card.period ? <span className="text-ink-soft">{card.period}</span> : null}
                  </div>
                  {tip ? <p className="flex gap-2 text-ink-soft"><AiMark /> {tip}</p> : null}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" id={`up-${ref}`} aria-label={t(`${card.title} 위로 이동`, `Move ${card.title} up`)} disabled={!editable || index === 0} onClick={() => move(ref, -1)} className="h-8 rounded-full border border-rule px-3 disabled:opacity-40">{t("위로", "Up")}</button>
                    <button type="button" id={`down-${ref}`} aria-label={t(`${card.title} 아래로 이동`, `Move ${card.title} down`)} disabled={!editable || index === variant.order.length - 1} onClick={() => move(ref, 1)} className="h-8 rounded-full border border-rule px-3 disabled:opacity-40">{t("아래로", "Down")}</button>
                    <button type="button" aria-label={t(`${card.title} 빼기`, `Remove ${card.title}`)} disabled={!editable} onClick={() => update({ order: variant.order.filter(r => r !== ref) })} className="h-8 rounded-full px-3 underline underline-offset-4">{t("빼기", "Remove")}</button>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        <details open className="sheet p-4 text-sm">
          <summary className="cursor-pointer font-semibold">{t("추가할 수 있는 항목", "Items you can add")}</summary>
          <ul className="mt-3 flex flex-col gap-2">
            {addable.map(card => (
              <li key={card.ref} className="flex items-center justify-between gap-2">
                <span>{card.title || t("제목 없는 항목", "Untitled item")}</span>
                <button type="button" aria-label={t(`${card.title} 넣기`, `Add ${card.title}`)} disabled={!editable} onClick={() => update({ order: [...variant.order, card.ref] })} className="h-8 rounded-full border border-rule px-3">{t("넣기", "Add")}</button>
              </li>
            ))}
            {addable.length === 0 ? <li className="text-ink-soft">{t("더 넣을 항목이 없어요.", "Nothing else to add.")}</li> : null}
          </ul>
        </details>

        <section aria-labelledby="wording-heading" className="flex flex-col gap-4">
          <h3 id="wording-heading" className="font-semibold">{t("이 공고용 문구", "Wording for this posting")}</h3>
          <p className="text-2xs text-ink-soft">{t("비워 두면 기본 이력서 내용을 써요.", "Leave empty to use your base résumé.")}</p>
          <Wording label={t("자기소개", "Introduction")} value={variant.body} base={base.body} editable={editable} onChange={body => update({ body })} />
          <Wording label={t("지원 동기", "Motivation")} value={variant.motivation} base={base.motivation} editable={editable} onChange={motivation => update({ motivation })} />
          {variant.order.map(ref => cardOf(ref)).filter((c): c is BankCard => Boolean(c && (c.kind === "career" || c.kind === "project"))).map(card => (
            <label key={card.id} className="flex flex-col gap-1 text-sm">
              <span className="font-medium">{t(`‘${card.title || "제목 없는 항목"}’ 성과 문구`, `Result wording for ${card.title || "untitled entry"}`)}</span>
              <textarea
                value={variant.results[card.id] ?? ""}
                disabled={!editable}
                onChange={event => update({ results: { ...variant.results, [card.id]: event.target.value } })}
                rows={3}
                placeholder={card.result}
                className="rounded-lg border border-rule bg-sheet p-3 font-serif"
              />
            </label>
          ))}
        </section>

        <section aria-labelledby="compare-heading" className="sheet flex flex-col gap-3 p-5">
          <h3 id="compare-heading" className="font-semibold">{t("이 이력서와 공고 비교", "Compare this résumé with the posting")}</h3>
          <MatchSummary target={postingTarget(posting)} cards={variant.order.map(cardOf).filter((c): c is BankCard => Boolean(c))} />
        </section>
      </div>

      <aside aria-labelledby="preview-heading" className="sheet flex flex-col gap-4 p-5 lg:sticky lg:top-6 lg:self-start">
        <div className="flex items-center justify-between gap-3">
          <h3 id="preview-heading" className="font-semibold">{t("미리 보기", "Preview")}</h3>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(tailoredText(materialized));
                setCopied(t("복사했어요.", "Copied."));
              } catch {
                setCopied(t("복사하지 못했어요. 직접 선택해 복사하세요.", "Couldn't copy. Select the text and copy it yourself."));
              }
            }}
            className="h-9 rounded-full border border-rule px-4 text-sm"
          >
            {t("텍스트 복사", "Copy as text")}
          </button>
        </div>
        <p role="status" className="text-2xs text-ink-soft">{copied}</p>
        <p className="text-2xs text-ink-soft">{t("이름·연락처는 기본 이력서를 그대로 써요.", "Name and contact details come from your base résumé.")}</p>
        {materialized.body.trim() ? <Section title={t("자기소개", "Introduction")} tailored={materialized.bodyTailored}>{materialized.body}</Section> : null}
        {materialized.motivation.trim() ? <Section title={t("지원 동기", "Motivation")} tailored={materialized.motivationTailored}>{materialized.motivation}</Section> : null}
        {sections.map(section => (
          <Section key={section.ref} title={t(CARD_KIND_LABEL[section.card.kind][0], CARD_KIND_LABEL[section.card.kind][1])} tailored={section.resultTailored}>
            <span className="font-semibold">{section.card.title}</span>
            {section.card.kind === "career" || section.card.kind === "project" ? (
              <span className="block text-ink-soft">{[section.card.subtitle, section.card.period].filter(Boolean).join(" · ")}{section.result ? ` — ${section.result}` : ""}</span>
            ) : section.card.text ? <span className="block">{section.card.text}</span> : null}
          </Section>
        ))}
        {copied === "" && sections.length === 0 && !materialized.body && !materialized.motivation ? <p className="text-sm text-ink-soft">{t("넣은 항목과 문구가 여기에 보여요.", "Items and wording appear here.")}</p> : null}
        <p className="text-2xs text-ink-soft">{t("채용 사이트 자동 작성은 아직 기본 이력서를 써요.", "Automatic entry on job sites still uses your base résumé.")}</p>
      </aside>
    </div>
  );
}

function Wording({ label, value, base, editable, onChange }: { label: string; value: string; base: string; editable: boolean; onChange: (next: string) => void }) {
  const t = useCopy();
  return (
    <div className="flex flex-col gap-1 text-sm">
      <label className="font-medium">{label}</label>
      <textarea value={value} disabled={!editable} onChange={event => onChange(event.target.value)} rows={4} placeholder={base} className="rounded-lg border border-rule bg-sheet p-3 font-serif" />
      <button type="button" disabled={!editable} onClick={() => onChange(value.trim() ? "" : base)} className="w-fit text-sm underline underline-offset-4">
        {value.trim() ? t("기본으로 되돌리기", "Reset to base") : t("기본 내용 가져와 고치기", "Start from base text")}
      </button>
    </div>
  );
}

function Section({ title, tailored, children }: { title: string; tailored: boolean; children: ReactNode }) {
  const t = useCopy();
  return (
    <section className="flex flex-col gap-1 border-t border-rule pt-3 text-sm">
      <h4 className="flex items-center gap-2 font-semibold">
        {title} {tailored ? <Chip tone="mark">{t("이 공고용", "Tailored")}</Chip> : null}
      </h4>
      <div className="prose-writing font-serif leading-relaxed">{children}</div>
    </section>
  );
}
