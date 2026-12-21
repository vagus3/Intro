"use client";

import clsx from "clsx";
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from "lucide-react";
import type { ReactNode } from "react";

export type AlertTone = "info" | "success" | "warning" | "danger";

const TONE: Record<AlertTone, { box: string; icon: string; Icon: typeof Info }> = {
  info: { box: "border-info/30 bg-info-wash", icon: "text-info", Icon: Info },
  success: { box: "border-ok/30 bg-ok-wash", icon: "text-ok", Icon: CircleCheck },
  warning: { box: "border-warn/35 bg-warn-wash", icon: "text-warn", Icon: TriangleAlert },
  danger: { box: "border-danger/35 bg-danger-wash", icon: "text-danger", Icon: CircleAlert },
};

type AlertProps = {
  tone?: AlertTone;
  /** 요점. 무슨 일이 일어났는지 한 문장으로 쓴다. */
  title: ReactNode;
  /** 이유와 사용자가 할 일. */
  children?: ReactNode;
  /** 버튼이나 링크. 동사로 시작하는 문구를 쓴다(예: "카드 변경하기"). */
  action?: ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
  /** "inline"은 카드 안, "banner"는 화면 상단에 가로로 꽉 채운다. */
  layout?: "inline" | "banner";
  className?: string;
};

/**
 * 알림 배너. danger·warning은 role="alert"로 즉시 읽히고, info·success는 role="status"로 조용히 알린다.
 * 색만으로 전달하지 않도록 아이콘과 제목이 항상 함께 나온다.
 */
export function Alert({
  tone = "info", title, children, action, onDismiss, dismissLabel = "닫기", layout = "inline", className,
}: AlertProps) {
  const { box, icon, Icon } = TONE[tone];
  const urgent = tone === "danger" || tone === "warning";
  return (
    <div
      role={urgent ? "alert" : "status"}
      data-tone={tone}
      className={clsx(
        "flex gap-3 border px-4 py-3 text-sm",
        layout === "banner" ? "rounded-none border-x-0 sm:items-center" : "rounded-sheet",
        box,
        className,
      )}
    >
      <Icon size={18} aria-hidden="true" className={clsx("mt-0.5 shrink-0", icon)} />
      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <p className="font-semibold text-ink">{title}</p>
          {children && <div className="mt-0.5 text-ink-soft">{children}</div>}
        </div>
        {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={dismissLabel}
          className="-mr-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-control text-ink-soft hover:bg-ink/5 hover:text-ink"
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
