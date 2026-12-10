import clsx from "clsx";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "quiet" | "danger";

const VARIANT: Record<Variant, string> = {
  primary: "bg-accent text-white hover:bg-[#273d99] border border-accent",
  secondary: "bg-sheet text-ink border border-rule-strong hover:border-ink",
  quiet: "bg-transparent text-ink-soft hover:text-accent hover:bg-accent-wash border border-transparent",
  danger: "bg-sheet text-over border border-over/40 hover:border-over",
};

type Size = "md" | "sm" | "icon" | "icon-sm" | "block";

const BASE =
  "inline-flex items-center gap-2 rounded-control font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none";
/**
 * 크기. 높이·안쪽 여백·줄바꿈은 className으로 덮어쓰지 말고 여기서 고른다
 * (Tailwind는 같은 속성의 클래스를 적힌 순서가 아니라 스타일시트 순서로 적용해서, px-0 같은 덮어쓰기가 지기도 한다).
 * - sm: 카드 안의 '수정·삭제'처럼 글 사이에 놓는 작은 버튼. 밑줄 링크 대신 쓴다.
 * - icon, icon-sm: 아이콘만 있는 정사각형 버튼(aria-label 필수).
 * - block: 여러 줄 글이 들어가는 버튼(목록 항목, 안내 문장).
 */
const SIZE: Record<Size, string> = {
  md: "justify-center px-3.5 h-9 text-sm whitespace-nowrap",
  sm: "justify-center px-2.5 h-8 text-sm whitespace-nowrap",
  icon: "justify-center h-9 w-9 shrink-0",
  "icon-sm": "justify-center h-8 w-8 shrink-0",
  block: "justify-between min-h-9 px-3.5 py-2 text-sm text-left",
};

export function Button({
  variant = "secondary",
  size = "md",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: Size }) {
  return <button type="button" className={clsx(BASE, SIZE[size], VARIANT[variant], className)} {...props} />;
}

export function LinkButton({
  variant = "secondary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={clsx(BASE, SIZE[size], VARIANT[variant], className)} {...props} />;
}

export function Chip({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "grid" | "over" | "mark" | "accent" }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-chip border px-2 py-0.5 text-2xs font-medium",
        tone === "plain" && "border-rule bg-desk/60 text-ink-soft",
        tone === "grid" && "border-grid bg-grid-wash text-grid-ink",
        tone === "over" && "border-over/30 bg-over-wash text-over",
        tone === "mark" && "border-transparent bg-mark/70 text-ink",
        tone === "accent" && "border-transparent bg-accent-wash text-accent",
      )}
    >
      {children}
    </span>
  );
}

/** D-day 표시. 3일 이내는 강조. */
export function DDay({ days, size = "md" }: { days: number; size?: "md" | "lg" }) {
  const soon = days <= 3;
  return (
    <span
      className={clsx(
        "font-semibold tabular-nums",
        size === "lg" ? "text-xl" : "text-sm",
        soon ? "text-soon" : "text-ink-soft",
      )}
      aria-label={`마감 ${days}일 전`}
    >
      D-{days}
    </span>
  );
}

/** 생성형 AI 사용 고지(AI 기본법: 문서 작성 지원 서비스는 화면 내 표시·사전 안내) */
export function AiMark({ className }: { className?: string }) {
  return (
    <span
      className={clsx(
        "inline-flex h-5 shrink-0 items-center rounded-[5px] border border-ink/70 px-1.5 text-[11px] font-semibold leading-none text-ink",
        className,
      )}
      title="생성형 AI가 만든 결과물입니다"
    >
      AI
    </span>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-col gap-4 border-b border-rule pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        <h1 className="text-[1.75rem] font-semibold leading-tight tracking-[-0.01em] text-ink">{title}</h1>
        {description && <p className="mt-2 text-ink-soft">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-base font-semibold text-ink">{children}</h2>
      {aside && <div className="text-sm text-ink-soft">{aside}</div>}
    </div>
  );
}
