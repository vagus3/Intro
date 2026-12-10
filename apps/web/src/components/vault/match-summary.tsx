"use client";

import { Check, Minus } from "lucide-react";

import { useCopy } from "@/components/display-preferences";
import { Chip } from "@/components/ui";
import type { BankCard } from "@/lib/vault-items";
import { matchPosting, type PostingTarget, type TermMatch } from "@/lib/vault-match";

export function MatchSummary({ target, cards }: { target: PostingTarget; cards: BankCard[] }) {
  const t = useCopy();
  const result = matchPosting(target, cards);
  const titleOf = (ref: string) => cards.find(card => card.ref === ref)?.title || t("제목 없는 항목", "Untitled item");
  const count = (rows: TermMatch[]) => `${rows.filter(row => row.matched).length}/${rows.length}`;
  const nothing = target.required.length + target.preferred.length + target.talent.length === 0;

  return (
    <div className="flex flex-col gap-4 text-sm" aria-live="polite">
      {nothing ? (
        <p className="text-ink-soft">{t("이 공고에는 인재상·기술 정보가 없어요. AI 추천은 문항을 기준으로 해요.", "This posting has no talent or skill details. AI advice works from the questions.")}</p>
      ) : (
        <>
          <p className="font-medium">
            {t("필수 기술", "Required")} {count(result.required)} · {t("우대 기술", "Preferred")} {count(result.preferred)} · {t("인재상", "Talent")} {count(result.talent)}
          </p>
          <Group title={t("필수 기술", "Required skills")} rows={result.required} titleOf={titleOf} />
          <Group title={t("우대 기술", "Preferred skills")} rows={result.preferred} titleOf={titleOf} />
          <Group title={t("인재상", "Talent")} rows={result.talent} titleOf={titleOf} />
          {result.extraSkills.length ? (
            <p className="text-ink-soft">
              {t("공고에 없는 내 기술", "Your skills not on this posting")}: {result.extraSkills.join(", ")}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

function Group({ title, rows, titleOf }: { title: string; rows: TermMatch[]; titleOf: (ref: string) => string }) {
  const t = useCopy();
  if (rows.length === 0) return null;
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <h3 className="font-semibold text-ink">{title}</h3>
      <ul className="flex flex-col gap-2">
        {rows.map(row => (
          <li key={row.term} className="flex flex-wrap items-center gap-2">
            <Chip tone={row.matched ? "mark" : "plain"}>
              {row.matched ? <Check size={12} aria-hidden="true" /> : <Minus size={12} aria-hidden="true" />}
              {row.term}
            </Chip>
            <span className="text-ink-soft">{row.matched ? t("있음", "Covered") : t("아직 없음", "Not yet")}</span>
            {row.via.length ? <span className="text-ink-soft">· {row.via.map(titleOf).join(", ")}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
