import clsx from "clsx";

import type { LimitBasis } from "@/lib/text-rules";

const BASIS_LABEL: Record<LimitBasis, string> = {
  with_spaces: "공백 포함",
  without_spaces: "공백 제외",
  bytes: "바이트",
  words: "단어 수",
};

interface ManuscriptMeterProps {
  used: number;
  max: number;
  basis?: LimitBasis;
  /** 한 칸이 나타내는 분량. 기본: 제한을 최대 100칸 안에 담도록 10 단위로 자동 계산 */
  perCell?: number;
  columns?: number;
  cellSize?: number;
  /** 첫 화면 연출(칸이 한 번 차오름) */
  intro?: boolean;
  showLegend?: boolean;
  className?: string;
}

function autoPerCell(max: number): number {
  const raw = Math.ceil(max / 100);
  return Math.max(1, Math.ceil(raw / 10) * 10 || 10);
}

/**
 * 원고지 미터. 분량 제한을 원고지 칸으로 그린다.
 * 칸은 초록으로 차오르고, 제한을 넘긴 만큼은 빨간 칸이 이어 붙는다.
 */
export function ManuscriptMeter({
  used,
  max,
  basis = "with_spaces",
  perCell,
  columns = 20,
  cellSize = 10,
  intro = false,
  showLegend = true,
  className,
}: ManuscriptMeterProps) {
  const unit = perCell ?? autoPerCell(max);
  const totalCells = Math.max(1, Math.ceil(max / unit));
  const withinUsed = Math.min(used, max);
  const fullCells = Math.floor(withinUsed / unit);
  const remainder = withinUsed - fullCells * unit;
  // 초과량은 숫자로 모두 알리고, 원고지에는 한 줄까지만 덧붙인다.
  const overCells = Math.min(columns, Math.ceil(Math.max(0, used - max) / unit));
  const over = used > max;
  const remaining = max - used;
  const word = basis === "bytes" ? "바이트" : basis === "words" ? " 단어" : "자";

  const cells: { state: "empty" | "filled" | "partial" | "over"; fill?: number }[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    if (i < fullCells) cells.push({ state: "filled" });
    else if (i === fullCells && remainder > 0) cells.push({ state: "partial", fill: (remainder / unit) * 100 });
    else cells.push({ state: "empty" });
  }
  for (let i = 0; i < overCells; i += 1) cells.push({ state: "over" });

  const label = `${BASIS_LABEL[basis]} ${used.toLocaleString("ko-KR")}${word} / 제한 ${max.toLocaleString("ko-KR")}${word}`;

  return (
    <div className={clsx("flex flex-col gap-2", className)}>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={withinUsed}
        aria-valuetext={label}
        className={clsx("grid w-fit gap-[2px]", intro && "cells-intro")}
        style={{ gridTemplateColumns: `repeat(${columns}, ${cellSize}px)`, ["--cell" as string]: `${cellSize}px` }}
      >
        {cells.map((c, i) => (
          <span
            key={i}
            className="cell"
            data-state={c.state}
            style={{
              ["--i" as string]: i,
              ...(c.fill !== undefined ? { ["--fill" as string]: `${c.fill}%` } : {}),
            }}
          />
        ))}
      </div>
      {showLegend && (
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-2xs text-ink-soft">
          <span>
            <strong className={clsx("text-sm font-semibold", over ? "text-over" : "text-ink")}>
              {used.toLocaleString("ko-KR")}
            </strong>
            <span> / {max.toLocaleString("ko-KR")}{word}</span>
          </span>
          <span className={clsx(over && "font-medium text-over")}>
            {over
              ? `${Math.abs(remaining).toLocaleString("ko-KR")}${word} 초과`
              : `${remaining.toLocaleString("ko-KR")}${word} 남음`}
          </span>
          <span className="text-ink-faint">
            한 칸 {unit}
            {word}
          </span>
        </p>
      )}
    </div>
  );
}
