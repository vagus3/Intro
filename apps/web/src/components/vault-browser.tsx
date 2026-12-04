"use client";

import clsx from "clsx";
import { useMemo, useState } from "react";

import { Chip } from "@/components/ui";
import { KIND_LABEL, type Experience } from "@/lib/mock-data";

const STAR = [
  { key: "situation", label: "상황" },
  { key: "task", label: "과제" },
  { key: "action", label: "행동" },
  { key: "result", label: "결과" },
] as const;

export function VaultBrowser({ items }: { items: Experience[] }) {
  const tags = useMemo(() => [...new Set(items.flatMap((e) => e.tags))], [items]);
  const [tag, setTag] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState(items[0]?.id);
  const visible = tag ? items.filter((e) => e.tags.includes(tag)) : items;
  const selected = visible.find((e) => e.id === selectedId) ?? visible[0];

  return (
    <div className="flex flex-col gap-6">
      <div role="group" aria-label="역량으로 거르기" className="flex flex-wrap gap-2">
        <FilterButton active={tag === null} onClick={() => setTag(null)}>
          전체 {items.length}
        </FilterButton>
        {tags.map((t) => (
          <FilterButton key={t} active={tag === t} onClick={() => setTag(t)}>
            {t}
          </FilterButton>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <ul className="flex flex-col gap-2" aria-label="경험 목록">
          {visible.map((e) => {
            const filled = STAR.filter((s) => e.star[s.key].trim()).length;
            const active = selected?.id === e.id;
            return (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(e.id)}
                  aria-pressed={active}
                  className={clsx(
                    "flex w-full flex-col gap-2 rounded-sheet border bg-sheet p-4 text-left transition-colors",
                    active ? "border-ink" : "border-rule hover:border-rule-strong",
                  )}
                >
                  <span className="flex items-center justify-between gap-3 text-2xs text-ink-soft">
                    <span>{KIND_LABEL[e.kind]}</span>
                    <span>{e.period}</span>
                  </span>
                  <span className="font-semibold text-ink">{e.title}</span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {e.tags.map((t) => (
                      <Chip key={t}>{t}</Chip>
                    ))}
                  </span>
                  <span className="flex items-center justify-between text-2xs text-ink-soft">
                    <span>STAR {filled}/4 작성</span>
                    <span>{e.usedIn > 0 ? `지원서 ${e.usedIn}곳에 사용` : "아직 사용 안 함"}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {selected && (
          <article className="sheet flex flex-col lg:sticky lg:top-6 lg:self-start" aria-labelledby="exp-title">
            <header className="flex flex-col gap-2 border-b border-rule p-6">
              <span className="text-2xs text-ink-soft">
                {KIND_LABEL[selected.kind]}, {selected.period}
              </span>
              <h2 id="exp-title" className="text-xl font-semibold leading-snug">
                {selected.title}
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {selected.tags.map((t) => (
                  <Chip key={t} tone="grid">
                    {t}
                  </Chip>
                ))}
              </div>
            </header>
            <dl className="flex flex-col divide-y divide-rule">
              {STAR.map((s) => (
                <div key={s.key} className="grid gap-1 px-6 py-4 sm:grid-cols-[56px_minmax(0,1fr)] sm:gap-4">
                  <dt className="pt-1 text-sm font-semibold text-ink-soft">{s.label}</dt>
                  <dd className="prose-writing text-[1rem] leading-[1.85] text-ink">
                    {selected.star[s.key] || <span className="font-sans text-sm text-ink-faint">비어 있어요</span>}
                  </dd>
                </div>
              ))}
            </dl>
          </article>
        )}
      </div>
    </div>
  );
}

function FilterButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={clsx(
        "h-8 rounded-full border px-3 text-sm transition-colors",
        active ? "border-ink bg-ink text-white" : "border-rule bg-sheet text-ink-soft hover:border-rule-strong hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
