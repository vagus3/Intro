"use client";


import { useCopy } from "@/components/display-preferences";
import { LinkButton } from "@/components/ui";
import { useResumeRecord } from "@/lib/resume-store";
import { bankCards, completeness, timeline } from "@/lib/vault-items";
import { useItemsSnapshot, useVariantsSnapshot } from "@/lib/vault-store";

/** 지원 현황의 보관함 요약. 실제 개수와 한 줄 안내만 보여 준다(그래프 없음). */
export function VaultSummary() {
  const t = useCopy();
  const { record } = useResumeRecord();
  const itemSnap = useItemsSnapshot();
  const variantSnap = useVariantsSnapshot();
  if (itemSnap.status !== "ready" || variantSnap.status !== "ready") {
    return <p className="text-sm text-ink-soft">{t("불러오는 중…", "Loading…")}</p>;
  }
  const items = itemSnap.value;
  const cards = bankCards(record, items);
  const resumeCount = cards.filter(card => card.source === "resume").length;
  const skills = items.filter(item => item.kind === "skill").length;
  const traits = items.filter(item => item.kind === "trait").length;
  const activities = items.filter(item => item.kind === "activity").length;
  const postingsCount = variantSnap.value.length;
  const gaps = timeline(cards).byYear.flatMap(group => group.entries).filter(entry => completeness(entry.card).length > 0).length;

  const total = cards.length + postingsCount;
  const guide =
    total === 0 ? { ko: "아직 담은 항목이 없어요.", en: "Nothing in your library yet.", href: null }
    : skills === 0 ? { ko: "기술 스택을 추가하면 공고의 필수 기술과 바로 비교할 수 있어요.", en: "Add skills to compare them with a posting's required skills right away.", href: "/vault?add=skill" }
    : gaps > 0 ? { ko: `보완할 점이 ${gaps}개 있어요.`, en: `${gaps} points to strengthen.`, href: "/vault?view=timeline" }
    : { ko: "항목을 골라 공고에 맞는 추천을 받아 보세요.", en: "Pick items and get advice for a posting.", href: "/vault" };

  const rows: Array<[string, number]> = [
    [t("이력서 경력·프로젝트", "Résumé entries"), resumeCount],
    [t("기술 스택", "Skills"), skills],
    [t("성격·강점", "Strengths"), traits],
    [t("활동", "Activities"), activities],
    [t("공고별 이력서", "Résumés by posting"), postingsCount],
  ];

  return (
    <div className="flex flex-col gap-3">
      <dl className="flex flex-col text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 border-b border-rule py-2">
            <dt className="text-ink-soft">{label}</dt>
            <dd className="whitespace-nowrap font-semibold text-ink">{t(`${value}개`, String(value))}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-ink">
        {guide.href ? <LinkButton href={guide.href} scroll={false} size="block">{t(guide.ko, guide.en)}</LinkButton> : t(guide.ko, guide.en)}
      </p>
    </div>
  );
}
