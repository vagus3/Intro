"use client";

import clsx from "clsx";
import { useId, useState } from "react";

export function ConsentToggle({ label, description, defaultOn = false }: { label: string; description: string; defaultOn?: boolean }) {
  const [on, setOn] = useState(defaultOn);
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-6">
      <div>
        <p id={`${id}-label`} className="font-medium">
          {label}
        </p>
        <p id={`${id}-desc`} className="mt-1 text-sm text-ink-soft">
          {description}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-desc`}
        onClick={() => setOn((v) => !v)}
        className={clsx(
          "relative mt-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors",
          on ? "border-ink bg-ink" : "border-rule-strong bg-desk",
        )}
      >
        <span
          className={clsx("inline-block h-4 w-4 rounded-full bg-white shadow transition-transform", on ? "translate-x-6" : "translate-x-1")}
        />
        <span className="sr-only">{on ? "켜짐" : "꺼짐"}</span>
      </button>
    </div>
  );
}
