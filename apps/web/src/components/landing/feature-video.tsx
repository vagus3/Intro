"use client";

import { BatteryFull, Pause, Play, Signal, Wifi } from "lucide-react";
import { useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from "react";

import { useDisplayPreference } from "@/components/display-preferences";

export type FeatureVideoProps = {
  src: string; poster: string; width: number; height: number;
  name: string;          // 짧은 이름. video aria-label, 버튼 이름 `${name} 재생` / `${name} 일시정지`
  caption: string;       // figcaption
  description: string;   // sr-only 설명. video aria-describedby
  tab?: ReactNode;       // 아이콘+화면 이름(서버에서 JSX로 넘김). 없으면 탭 없음
  priority?: boolean;    // 히어로: preload="metadata", 포스터 즉시
  active?: boolean;      // 고정 무대에서 지금 단계의 화면인지. 아니면 보이는 자리에 있어도 재생하지 않는다(기본 true)
  device?: "web" | "phone"; // web: 브라우저 탭이 달린 3:2 화면, phone: 홈 화면에 추가한(PWA) 휴대폰 화면(1:2, 상태 표시줄)
  id?: string; className?: string;
};

// 화면에 절반 이상 보이면 자동 재생하고, 벗어나면 멈춘다(소리 없음, 반복).
// 시스템의 동작 줄이기와 상관없이 재생하되, 앱 설정에서 동작 효과를 줄였으면 자동 재생하지 않는다. 일시정지 버튼은 늘 있다.
// 고정 무대(FeatureShowcase)에서는 영상 넷이 한자리에 겹쳐 있으므로, 지금 단계(active)인 영상만 재생하고
// 다른 단계로 넘어가면 멈춘다. 다시 그 단계로 돌아오면 처음부터 재생한다(사용자가 멈춘 영상은 그대로 둔다).
export function FeatureVideo({ src, poster, width, height, name, caption, description, tab, priority = false, active = true, device = "web", id, className }: FeatureVideoProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const userPaused = useRef(false);
  const visible = useRef(false);
  const current = useRef(active);
  const auto = useRef(true);
  const descriptionId = useId();
  const autoPlay = !useDisplayPreference("reduceMotion");
  const [near, setNear] = useState(priority);
  const [playing, setPlaying] = useState(false);

  // 보이는 자리에 있고 지금 단계면 자동 재생, 아니면 멈춤. 자동 재생이 꺼져 있으면 사용자가 누른 재생은 건드리지 않는다.
  const sync = useEffectEvent((restart: boolean) => {
    const video = ref.current;
    if (!video) return;
    if (!visible.current || !current.current) { if (!video.paused) video.pause(); return; }
    if (!auto.current || userPaused.current) return;
    if (restart && video.currentTime > 0) video.currentTime = 0;
    void video.play().catch(() => {});
  });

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
    auto.current = autoPlay;
    if (!autoPlay) video.pause();
    const observer = new IntersectionObserver(([entry]) => {
      visible.current = entry.intersectionRatio >= 0.5;
      sync(false);
    }, { threshold: [0, 0.5] });
    observer.observe(video);
    return () => observer.disconnect();
  }, [autoPlay]);

  useEffect(() => {               // 고정 무대의 단계가 바뀌면 재생할 영상을 바꾼다
    if (current.current === active) return;
    current.current = active;
    sync(active);
  }, [active]);

  function toggle() {
    const video = ref.current;
    if (!video) return;
    if (video.paused) { userPaused.current = false; void video.play().catch(() => {}); }
    else { userPaused.current = true; video.pause(); }
  }

  const frame = (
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
  );

  return (
    <figure id={id} className={["feature-video", className].filter(Boolean).join(" ")} data-device={device}>
      {device === "phone" ? (
        // 홈 화면에 추가해 앱처럼 연 화면(PWA): 주소창 없이 휴대폰 상태 표시줄 아래에 앱이 바로 보인다
        <div className="feature-video-phone">
          <div className="feature-video-screen">
            <p className="feature-video-status" aria-hidden="true">
              <span>9:41</span>
              <span className="feature-video-island" />
              <span className="feature-video-signal"><Signal size={13} /><Wifi size={13} /><BatteryFull size={16} /></span>
            </p>
            {frame}
          </div>
        </div>
      ) : (
        <>
          {tab && <p className="feature-video-tab">{tab}</p>}
          {frame}
        </>
      )}
      <figcaption>{caption}</figcaption>
      <p className="sr-only" id={descriptionId}>{description}</p>
    </figure>
  );
}
