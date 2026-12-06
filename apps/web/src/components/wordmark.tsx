import clsx from "clsx";

/**
 * 원고지 한 칸 안에 선 i 모양의 사람. 글자 하나하나를 세는 서비스이자, 그 글을 쓰는 사람이라는 뜻.
 * i의 점은 머리, 세로획은 몸통, 아래 끝은 가는 두 다리, 어깨에서 내려오는 곧은 팔.
 */
export function Wordmark({ className, size = 22 }: { className?: string; size?: number }) {
  return (
    <span className={clsx("inline-flex items-center gap-2 text-ink", className)}>
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <rect x="1.5" y="1.5" width="21" height="21" rx="2" fill="none" stroke="#344dbe" strokeWidth="1.6" />
        <g fill="none" stroke="#17243a" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10.5 13.9 12 10.8l1.5 3.1" strokeWidth="1" />
          <path d="M12 9.8v4.8" strokeWidth="1.9" />
          <path d="M12 14.4l-.9 2.9M12 14.4l.9 2.9" strokeWidth="1" />
        </g>
        <circle cx="12" cy="6.2" r="1.45" fill="#17243a" />
      </svg>
      <span className="font-serif text-[1.35rem] font-semibold leading-none tracking-[-0.02em]">intro</span>
    </span>
  );
}
