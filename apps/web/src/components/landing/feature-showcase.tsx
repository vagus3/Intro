"use client";

import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";

import { useDisplayPreference } from "@/components/display-preferences";
import { FeatureVideo, type FeatureVideoProps } from "./feature-video";

export type ShowcaseStep = {
  id: string;        // 섹션 id(기능 바로가기 주소). 설명 안의 제목 id는 `${id}-title`
  label: string;     // 무대 위 단계 표시에 쓰는 짧은 이름
  copy: ReactNode;   // 설명(서버에서 JSX로 넘김)
  video: Omit<FeatureVideoProps, "active" | "priority" | "id" | "className">;
};

// 무대를 고정하는 화면 조건. landing-features.css의 @media 조건과 같게 둘 것.
const PINNED = "(min-width: 56.01rem) and (min-height: 36.01rem)";

function subscribePinned(notify: () => void) {
  const query = window.matchMedia(PINNED);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

/**
 * 고정 무대(스크롤리텔링). 넓고 충분히 높은 화면에서는 왼쪽 설명이 스크롤되는 동안 오른쪽 예시 화면이
 * position: sticky로 제자리에 남고, 화면 세로 가운데를 지난 설명의 영상으로 바뀐다. 지금 단계의 영상만 재생한다.
 * 문서 순서는 설명 → 그 영상 → 다음 설명 → 그 영상이라, 화면 읽기와 Tab 순서가 단계마다 이어진다.
 * 키보드로 설명이나 영상 버튼에 들어오면 그 단계로 바꾼다. 좁거나 낮은 화면에서는 고정하지 않고 차례로 쌓는다.
 */
export function FeatureShowcase({ steps }: { steps: ShowcaseStep[] }) {
  const pinned = useSyncExternalStore(subscribePinned, () => window.matchMedia(PINNED).matches, () => false);
  const still = useDisplayPreference("reduceMotion");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  // 지금 단계: 위쪽 끝이 화면 세로 가운데를 지난 설명 가운데 마지막 것. 무대가 화면 근처에 있을 때만 스크롤을 본다.
  useEffect(() => {
    const element = root.current;
    if (!element || !pinned) return;
    const copies = [...element.querySelectorAll<HTMLElement>(":scope > .showcase-copy")];
    let frame = 0;
    const update = () => {
      frame = 0;
      const middle = window.innerHeight / 2;
      let index = 0;
      copies.forEach((copy, i) => { if (copy.getBoundingClientRect().top <= middle) index = i; });
      setActive(index);
    };
    const request = () => { if (!frame) frame = requestAnimationFrame(update); };
    const listen = (on: boolean) => {
      if (on) {
        window.addEventListener("scroll", request, { passive: true });
        window.addEventListener("resize", request);
      } else {
        window.removeEventListener("scroll", request);
        window.removeEventListener("resize", request);
      }
    };
    let listening = false;
    const near = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting === listening) return;
      listening = entry.isIntersecting;
      listen(listening);
      request();
    });
    near.observe(element);
    return () => { near.disconnect(); listen(false); cancelAnimationFrame(frame); };
  }, [pinned]);

  // 무대 높이(--scene-h)를 재서 화면 세로 가운데에 고정한다. 재기 전에는 머리 바로 아래에 붙는다.
  useEffect(() => {
    const element = root.current;
    if (!element || !pinned) return;
    const scenes = [...element.querySelectorAll<HTMLElement>(":scope > .showcase-scene")];
    let last = 0;
    const resizer = new ResizeObserver(() => {
      const height = Math.ceil(Math.max(...scenes.map(scene => scene.offsetHeight)));
      if (height === last) return;
      last = height;
      element.style.setProperty("--scene-h", `${height}px`);
    });
    scenes.forEach(scene => resizer.observe(scene));
    return () => { resizer.disconnect(); element.style.removeProperty("--scene-h"); };
  }, [pinned]);

  return (
    <div ref={root} className="showcase wrap" style={{ "--steps": steps.length } as CSSProperties} data-still={still || undefined}>
      {steps.map((step, index) => {
        const on = index === active;
        return (
          <Fragment key={step.id}>
            <section id={step.id} className="showcase-copy" aria-labelledby={`${step.id}-title`} data-step={index}
              data-active={on || undefined} style={{ "--row": index + 1 } as CSSProperties} onFocus={() => setActive(index)}>
              <div className="section-copy feature-copy">{step.copy}</div>
            </section>
            <div className="showcase-scene" data-for={step.id} data-active={on || undefined} onFocus={() => setActive(index)}>
              <FeatureVideo {...step.video} active={!pinned || on} />
              <p className="showcase-progress" aria-hidden="true">
                <span><b>{index + 1}</b> / {steps.length} · {step.label}</span>
                <span className="showcase-bars">
                  {steps.map((other, i) => <span key={other.id} data-on={i <= index || undefined} />)}
                </span>
              </p>
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}
