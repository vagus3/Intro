"use client";

import { useLayoutEffect, useMemo, useRef } from "react";

import { useDisplayPreference } from "@/components/display-preferences";

type Range = { start: number; end: number; kind: "keyword" | "overflow" };

function buildRanges(text: string, terms: string[], overflowAt: number | null): Range[] {
  const ranges: Range[] = [];
  for (const term of terms) {
    if (!term) continue;
    let from = 0;
    for (;;) {
      const at = text.indexOf(term, from);
      if (at === -1) break;
      ranges.push({ start: at, end: at + term.length, kind: "keyword" });
      from = at + term.length;
    }
  }
  ranges.sort((a, b) => a.start - b.start);
  const merged: Range[] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r.start < last.end) last.end = Math.max(last.end, r.end);
    else merged.push({ ...r });
  }
  if (overflowAt === null) return merged;
  // 넘친 구간은 키워드 강조보다 우선
  const clipped = merged
    .filter((r) => r.start < overflowAt)
    .map((r) => ({ ...r, end: Math.min(r.end, overflowAt) }));
  return [...clipped, { start: overflowAt, end: text.length, kind: "overflow" }];
}

interface MarkedEditorProps {
  value: string;
  onChange: (value: string) => void;
  terms: string[];
  overflowAt: number | null;
  label: string;
  placeholder?: string;
}

/**
 * textarea 뒤에 같은 글꼴·줄바꿈 규칙의 '그림자' 층을 깔아 형광펜(공고 키워드)과
 * 제한 초과 구간을 표시한다. 글자는 textarea가, 강조는 그림자 층이 그린다.
 */
export function MarkedEditor({ value, onChange, terms, overflowAt, label, placeholder }: MarkedEditorProps) {
  const largeWriting = useDisplayPreference("largeWriting");
  const ref = useRef<HTMLTextAreaElement>(null);
  const ranges = useMemo(() => buildRanges(value, terms, overflowAt), [value, terms, overflowAt]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  }, [value, largeWriting]);

  const pieces: React.ReactNode[] = [];
  let cursor = 0;
  ranges.forEach((r, i) => {
    if (r.start > cursor) pieces.push(value.slice(cursor, r.start));
    const text = value.slice(r.start, r.end);
    pieces.push(
      r.kind === "keyword" ? (
        <mark key={i} className="marker text-transparent">
          {text}
        </mark>
      ) : (
        <mark key={i} className="rounded-[2px] bg-over-wash text-transparent underline decoration-over decoration-2 underline-offset-[6px]">
          {text}
        </mark>
      ),
    );
    cursor = r.end;
  });
  if (cursor < value.length) pieces.push(value.slice(cursor));

  const shared =
    "prose-writing whitespace-pre-wrap [overflow-wrap:anywhere] [word-break:keep-all] px-6 py-6 sm:px-8 sm:py-7";

  return (
    <div className="relative">
      <div aria-hidden="true" className={`${shared} pointer-events-none absolute inset-0 text-transparent`}>
        {pieces}
        {"\n"}
      </div>
      <textarea
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        placeholder={placeholder}
        spellCheck={false}
        rows={8}
        className={`${shared} relative block min-h-72 w-full resize-none overflow-hidden bg-transparent text-ink caret-ink outline-none placeholder:text-ink-faint`}
      />
    </div>
  );
}
