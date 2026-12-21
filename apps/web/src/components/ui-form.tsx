"use client";

import clsx from "clsx";
import { useId, type ComponentProps, type ReactNode } from "react";

const CONTROL =
  "w-full rounded-control border bg-sheet px-3 text-sm text-ink placeholder:text-ink-faint " +
  "focus:border-ink disabled:opacity-50 disabled:pointer-events-none " +
  "aria-[invalid=true]:border-danger aria-[invalid=true]:bg-danger-wash/40";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={clsx(CONTROL, "h-10 border-rule-strong", className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={clsx(CONTROL, "h-10 border-rule-strong", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={clsx(CONTROL, "min-h-24 border-rule-strong py-2 leading-relaxed", className)} {...props} />;
}

type ControlProps = { id: string; "aria-describedby"?: string; "aria-invalid"?: true };

/**
 * 라벨·도움말·오류를 한 묶음으로 연결한다. 오류가 있으면 aria-invalid와 aria-describedby가 자동으로 붙는다.
 * <Field label="이름">{(p) => <Input {...p} />}</Field>
 */
export function Field({
  label, hint, error, children, className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  children: (control: ControlProps) => ReactNode;
  className?: string;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={clsx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink">{label}</label>
      {children({ id, "aria-describedby": describedBy, ...(error ? { "aria-invalid": true as const } : {}) })}
      {hint && <p id={hintId} className="text-2xs text-ink-soft">{hint}</p>}
      {error && <p id={errorId} role="alert" className="text-2xs font-medium text-danger">{error}</p>}
    </div>
  );
}
