import clsx from "clsx";

/**
 * 원고지 한 칸 안에 선 i 모양의 사람. 글자 하나하나를 세는 서비스이자, 그 글을 쓰는 사람이라는 뜻.
 * i의 점은 머리, 세로획은 몸통, 아래는 두 갈래 다리, 양옆에 곧은 팔.
 */
export function Wordmark({ className, size = 22 }: { className?: string; size?: number }) {
  return (
    <span className={clsx("inline-flex items-center gap-2 text-ink", className)}>
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <rect x="1.5" y="1.5" width="21" height="21" rx="2" fill="none" stroke="#344dbe" strokeWidth="1.6" />
        <g fill="none" stroke="#17243a" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8.7 13.4 12 11.4l3.3 2" strokeWidth="1.7" />
          <path d="M12 9.6v4.9M12 14.5l-2 3.3M12 14.5l2 3.3" strokeWidth="2.6" />
        </g>
        <circle cx="12" cy="5.9" r="1.6" fill="#17243a" />
      </svg>
      <span className="font-serif text-[1.35rem] font-semibold leading-none tracking-[-0.02em]">intro</span>
    </span>
  );
}
