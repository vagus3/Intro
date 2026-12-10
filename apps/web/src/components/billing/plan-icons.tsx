import type { ReactNode } from "react";

import type { PlanId } from "@/lib/billing";

/**
 * 요금제 아이콘: 원고지 칸 안의 사람 모양 i(로고)에서 출발해 칸이 늘어난다.
 * Free 한 칸, Lite 두 칸(사람 + 글), Frontier 세 칸 + 반짝임. 색은 글자색(currentColor)을 따른다.
 * 칸은 14단위로 그리고 크기만 키운다(선 굵기는 화면에서 그대로).
 */
const UNIT = 14;
const line = { vectorEffect: "non-scaling-stroke" as const };

function Cell({ x, y, size, children }: { x: number; y: number; size: number; children?: ReactNode }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size / UNIT})`}>
      <rect width={UNIT} height={UNIT} rx={1.6} {...line} />
      {children}
    </g>
  );
}

function Person() {
  return (
    <>
      <circle cx={7} cy={3.9} r={1.3} fill="currentColor" stroke="none" />
      <path d="M7 6.3v3.6" strokeWidth={2.2} {...line} />
      <path d="M6.55 6.6 5.4 9.4M7.45 6.6 8.6 9.4" {...line} />
      <path d="M6.65 9.6 6.3 12.4M7.35 9.6 7.7 12.4" {...line} />
    </>
  );
}

const Lines = ({ short = false }: { short?: boolean }) => <path d={`M3.5 5.5h7M3.5 9h${short ? 4 : 7}`} {...line} />;

export function PlanIcon({ plan, size = 52 }: { plan: PlanId; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" fill="none" stroke="currentColor" strokeWidth={1.5}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="plan-icon">
      {plan === "free" && <Cell x={13} y={13} size={30}><Person /></Cell>}
      {plan === "lite" && (
        <>
          <Cell x={4} y={16} size={24}><Person /></Cell>
          <Cell x={28} y={16} size={24}><Lines /></Cell>
        </>
      )}
      {plan === "frontier" && (
        <>
          <Cell x={2.5} y={24} size={17}><Person /></Cell>
          <Cell x={19.5} y={24} size={17}><Lines /></Cell>
          <Cell x={36.5} y={24} size={17}><Lines short /></Cell>
          <path d="M45 6c.6 2.9 1.6 3.9 4.5 4.5-2.9.6-3.9 1.6-4.5 4.5-.6-2.9-1.6-3.9-4.5-4.5 2.9-.6 3.9-1.6 4.5-4.5z" fill="currentColor" stroke="none" />
        </>
      )}
    </svg>
  );
}
