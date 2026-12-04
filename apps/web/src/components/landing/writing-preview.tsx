"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useDisplayPreference } from "@/components/display-preferences";

const query="(prefers-reduced-motion: reduce)";
function subscribe(notify:()=>void) {
  const media=window.matchMedia(query);
  media.addEventListener("change",notify);
  return ()=>media.removeEventListener("change",notify);
}
export function WritingPreview() {
  const ref=useRef<HTMLVideoElement>(null);
  const systemReduce=useSyncExternalStore(subscribe,()=>window.matchMedia(query).matches,()=>true);
  const reduce=useDisplayPreference("reduceMotion");
  const autoPlay=!systemReduce && !reduce;
  useEffect(()=>{
    const video=ref.current;
    if (!video) return;
    if (!autoPlay) video.pause();
    else void video.play().catch(()=>{ /* Native controls remain available when autoplay is blocked. */ });
  },[autoPlay]);
  return <figure id="how" className="workflow-video">
    <video ref={ref} width="960" height="640" autoPlay={autoPlay} muted playsInline loop controls preload="metadata"
      poster="/media/resume-workflow.webp" aria-label="작성 과정과 채용 양식별 변환 시연" aria-describedby="workflow-caption">
      <source src="/media/resume-workflow.mp4" type="video/mp4"/>
      <a href="/media/resume-workflow.mp4">작성 과정 영상 보기</a>
    </video>
    <figcaption id="workflow-caption">같은 경험이 경력형의 두 입력칸과 자소서형의 한 문항에 들어가는 과정</figcaption>
  </figure>;
}
