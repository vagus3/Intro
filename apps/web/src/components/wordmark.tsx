import clsx from "clsx";

/** 원고지 한 칸 안에 들어간 i. 글자 하나하나를 세는 서비스라는 뜻. */
export function Wordmark({ className, size = 22 }: { className?: string; size?: number }) {
  return (
    <span className={clsx("inline-flex items-center gap-2 text-ink", className)}>
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <rect x="1.5" y="1.5" width="21" height="21" rx="2" fill="none" stroke="#344dbe" strokeWidth="1.6" />
        <path d="M12 9.6v8.2" stroke="#17243a" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="12" cy="5.9" r="1.6" fill="#17243a" />
      </svg>
      <span className="font-serif text-[1.35rem] font-semibold leading-none tracking-[-0.02em]">intro</span>
    </span>
  );
}
