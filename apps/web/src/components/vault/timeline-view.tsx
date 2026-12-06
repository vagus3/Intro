"use client";

import Link from "next/link";
import { useState } from "react";

import { useCopy } from "@/components/display-preferences";
import { Chip } from "@/components/ui";
import { CARD_KIND_LABEL, LEVEL_LABEL, completeness, timeline, type BankCard, type SkillLevel, type TimelineEntry } from "@/lib/vault-items";

export function TimelineView({ cards }: { cards: BankCard[] }) {
  const t = useCopy();
  const [mode, setMode] = useState<"year" | "kind">("year");
  const grouped = timeline(cards);
  const entries = grouped.byYear.flatMap(group => group.entries);
  const undated = entries.filter(entry => entry.period.start === null).length;
  const gaps = entries.filter(entry => entry.hints.length > 0).length;
  const skills = cards.filter(card => card.kind === "skill");
  const traits = cards.filter(card => card.kind === "trait");
  const levels: SkillLevel[] = ["confident", "used", "learning", ""];

  return (
    <div className="flex flex-col gap-8">
      <p role="status" className="text-sm text-ink-soft">
        {t(`활동 ${entries.length}개 · 기간 미입력 ${undated}개 · 보완할 점 ${gaps}개`, `${entries.length} activities · ${undated} without dates · ${gaps} to strengthen`)}
      </p>

      <div role="group" aria-label={t("정리 방식", "Grouping")} className="flex gap-2">
        {(["year", "kind"] as const).map(value => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
            className={`h-8 rounded-full border px-3 text-sm ${mode === value ? "border-ink bg-ink text-white" : "border-rule bg-sheet text-ink-soft"}`}
          >
            {value === "year" ? t("연도별", "By year") : t("종류별", "By type")}
          </button>
        ))}
      </div>

      <section aria-labelledby="skills-heading" className="sheet flex flex-col gap-3 p-5">
        <h2 id="skills-heading" className="font-semibold">{t("기술 스택", "Skills")}</h2>
        {skills.length === 0 ? <p className="text-sm text-ink-soft">{t("아직 기술 스택이 없어요.", "No skills yet.")}</p> : null}
        {levels.map(level => {
          const row = skills.filter(card => card.level === level);
          if (row.length === 0) return null;
          return (
            <div key={level || "none"} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-ink-soft">{t(LEVEL_LABEL[level][0], LEVEL_LABEL[level][1])}</span>
              {row.map(card => (
                <Chip key={card.ref} tone={level === "confident" ? "mark" : "plain"}>{card.title}</Chip>
              ))}
            </div>
          );
        })}
      </section>

      <section aria-labelledby="traits-heading" className="sheet flex flex-col gap-3 p-5">
        <h2 id="traits-heading" className="font-semibold">{t("성격·강점", "Strengths")}</h2>
        {traits.length === 0 ? <p className="text-sm text-ink-soft">{t("아직 성격·강점이 없어요.", "No strengths yet.")}</p> : null}
        <ul className="flex flex-col gap-2 text-sm">
          {traits.map(card => (
            <li key={card.ref} className="flex flex-col gap-1">
              <span className="font-semibold">{card.title}</span>
              {card.text ? <span className="prose-writing font-serif text-ink">{card.text}</span> : null}
              <span className="flex flex-wrap gap-1.5">
                {completeness(card).map(hint => (
                  <Chip key={hint.code}>{t(hint.ko, hint.en)}</Chip>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {entries.length === 0 ? (
        <div className="sheet flex flex-col gap-2 p-6 text-sm">
          <p>{t("정리할 활동이 없어요. 이력서에 경력·프로젝트를 적거나 보관함에 활동을 추가해 보세요.", "Nothing to organize yet. Add career or project entries to your résumé, or activities to the library.")}</p>
          <div className="flex gap-4">
            <Link href="/dashboard" className="underline underline-offset-4">{t("이력서 작성하기", "Write your résumé")}</Link>
            <Link href="/vault?add=activity" scroll={false} className="underline underline-offset-4">{t("활동 추가", "Add activity")}</Link>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          {(mode === "year" ? grouped.byYear : grouped.byKind).map(group => (
            <section key={group.key} aria-labelledby={`group-${group.key}`} className="flex flex-col gap-3">
              <h2 id={`group-${group.key}`} className="font-semibold">{t(group.label[0], group.label[1])}</h2>
              <ol className="flex flex-col divide-y divide-rule rounded-sheet border border-rule bg-sheet">
                {group.entries.map(entry => (
                  <Row key={entry.card.ref} entry={entry} />
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function Row({ entry }: { entry: TimelineEntry }) {
  const t = useCopy();
  const card = entry.card;
  const editHref = card.source === "resume" ? `/dashboard#entry-${card.id}` : `/vault?edit=${card.id}`;
  return (
    <li className="flex flex-col gap-2 p-4 md:grid md:grid-cols-[120px_minmax(0,1fr)] md:gap-4">
      <span className="text-sm text-ink-soft">{card.period || t("기간 미입력", "No dates")}</span>
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2 text-2xs text-ink-soft">
          <Chip>{t(CARD_KIND_LABEL[card.kind][0], CARD_KIND_LABEL[card.kind][1])}</Chip>
          {card.source === "resume" ? <Chip tone="grid">{t("이력서", "Résumé")}</Chip> : null}
        </div>
        <p className="font-semibold">{card.title || t("제목 없는 항목", "Untitled item")}</p>
        {card.subtitle ? <p className="text-sm text-ink-soft">{card.subtitle}</p> : null}
        {card.text ? <p className="line-clamp-1 text-sm text-ink">{card.text}</p> : null}
        {entry.hints.length ? (
          <div className="flex flex-wrap gap-1.5">
            {entry.hints.map(hint => <Chip key={hint.code}>{t(hint.ko, hint.en)}</Chip>)}
          </div>
        ) : null}
        <Link href={editHref} scroll={false} className="w-fit text-sm underline underline-offset-4">
          {card.source === "resume" ? t("이력서에서 고치기", "Edit in résumé") : t("고치기", "Edit")}
        </Link>
      </div>
    </li>
  );
}
