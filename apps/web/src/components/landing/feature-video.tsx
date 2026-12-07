"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { useDisplayPreference } from "@/components/display-preferences";

const QUERY = "(prefers-reduced-motion: reduce)";
function subscribe(notify: () => void) {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

type FeatureVideoProps = {
  src: string; poster: string; width: number; height: number;
  name: string;          // 짧은 이름. video aria-label, 버튼 이름 `${name} 재생` / `${name} 일시정지`
  caption: string;       // figcaption
  description: string;   // sr-only 설명. video aria-describedby
  tab?: ReactNode;       // 아이콘+화면 이름(서버에서 JSX로 넘김). 없으면 탭 없음
  priority?: boolean;    // 히어로: preload="metadata", 포스터 즉시
  id?: string; className?: string;
};

// 화면에 절반 이상 보일 때만 재생하고, 벗어나면 멈춘다. 동작 줄이기(시스템·앱 설정)에서는 자동 재생하지 않는다.
export function FeatureVideo({ src, poster, width, height, name, caption, description, tab, priority = false, id, className }: FeatureVideoProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const userPaused = useRef(false);
  const descriptionId = useId();
  const systemReduce = useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => true);
  const appReduce = useDisplayPreference("reduceMotion");
  const autoPlay = !systemReduce && !appReduce;
  const [near, setNear] = useState(priority);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {               // 포스터는 화면 반 개 앞에서 붙인다
    if (priority) return;
    const video = ref.current;
    if (!video) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setNear(true); observer.disconnect(); }
    }, { rootMargin: "50% 0px" });
    observer.observe(video);
    return () => observer.disconnect();
  }, [priority]);

  useEffect(() => {               // 절반 이상 보일 때만 재생, 벗어나면 정지
    const video = ref.current;
    if (!video) return;
    if (!autoPlay) video.pause();
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio >= 0.5) { if (autoPlay && !userPaused.current) void video.play().catch(() => {}); }
      else if (!video.paused) video.pause();
    }, { threshold: [0, 0.5] });
    observer.observe(video);
    return () => observer.disconnect();
  }, [autoPlay]);

  function toggle() {
    const video = ref.current;
    if (!video) return;
    if (video.paused) { userPaused.current = false; void video.play().catch(() => {}); }
    else { userPaused.current = true; video.pause(); }
  }

  return (
    <figure id={id} className={["feature-video", className].filter(Boolean).join(" ")}>
      {tab && <p className="feature-video-tab">{tab}</p>}
      <div className="feature-video-frame">
        <video ref={ref} width={width} height={height} muted playsInline loop
          preload={priority ? "metadata" : "none"} poster={near ? poster : undefined}
          aria-label={name} aria-describedby={descriptionId}
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}>
          <source src={src} type="video/mp4" />
          <a href={src}>{name} 파일 열기</a>
        </video>
        <button type="button" className="feature-video-toggle" onClick={toggle}
          aria-label={`${name} ${playing ? "일시정지" : "재생"}`}>
          {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
        </button>
      </div>
      <figcaption>{caption}</figcaption>
      <p className="sr-only" id={descriptionId}>{description}</p>
    </figure>
  );
}
