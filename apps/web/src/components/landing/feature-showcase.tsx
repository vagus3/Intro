"use client";

import { Monitor, Smartphone } from "lucide-react";
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";

import { useDisplayPreference } from "@/components/display-preferences";
import { PHONE_POINTER_QUERY, isPhoneVisitor } from "@/lib/phone-visitor";
import { FeatureVideo, type FeatureVideoProps } from "./feature-video";

type Video = Omit<FeatureVideoProps, "active" | "priority" | "device" | "id" | "className">;

export type ShowcaseStep = {
  id: string;        // 섹션 id(기능 바로가기 주소). 설명 안의 제목 id는 `${id}-title`
  label: string;     // 무대 위 단계 표시에 쓰는 짧은 이름
  copy: ReactNode;   // 설명(서버에서 JSX로 넘김)
  video: Video;      // 웹 화면(PC 브라우저) 영상
  phone: Video;      // 폰 화면(홈 화면에 추가한 PWA) 영상
};

type View = "web" | "phone";

// 무대를 고정하는 화면 조건. landing-features.css의 @media 조건과 같게 둘 것.
const PINNED = "(min-width: 56.01rem) and (min-height: 36.01rem)";

function subscribePinned(notify: () => void) {
  const query = window.matchMedia(PINNED);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

// 휴대폰 방문자(주 입력이 터치 + 기기 화면 짧은 쪽 600px 미만, lib/phone-visitor.ts)면 처음에 폰 화면을 보여 준다
function subscribePointer(notify: () => void) {
  const query = window.matchMedia(PHONE_POINTER_QUERY);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

function phoneVisitorSnapshot() {
  return isPhoneVisitor({
    coarsePointer: window.matchMedia(PHONE_POINTER_QUERY).matches,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
  });
}

/**
 * 고정 무대(스크롤리텔링). 넓고 충분히 높은 화면에서는 왼쪽 설명이 스크롤되는 동안 오른쪽 예시 화면이
 * position: sticky로 제자리에 남고, 화면 세로 가운데를 지난 설명의 영상으로 바뀐다. 지금 단계의 영상만 재생한다.
 * 무대 위 도구 줄에서 웹 화면(PC 브라우저)과 폰 화면(PWA)을 고르면 네 단계가 모두 그 화면으로 바뀐다.
 * 처음에는 웹 화면, 휴대폰 방문자는 폰 화면이다. 서버 HTML은 기기를 모르니 웹 화면으로 그리고 브라우저에서 바로 바꾼다
 * (무대는 첫 화면보다 한참 아래라 바뀌는 모습이 보이지 않고, 웹 화면 영상도 받지 않는다). 사용자가 고르면 그 선택이 우선.
 * 문서 순서는 도구 줄 → 설명 → 그 영상 → 다음 설명 → 그 영상이라, 화면 읽기와 Tab 순서가 단계마다 이어진다.
 * 키보드로 설명이나 영상 버튼에 들어오면 그 단계로 바꾼다. 좁거나 낮은 화면에서는 고정하지 않고 차례로 쌓는다.
 */
export function FeatureShowcase({ steps }: { steps: ShowcaseStep[] }) {
  const pinned = useSyncExternalStore(subscribePinned, () => window.matchMedia(PINNED).matches, () => false);
  const still = useDisplayPreference("reduceMotion");
  const phoneVisitor = useSyncExternalStore(subscribePointer, phoneVisitorSnapshot, () => false);
  const [active, setActive] = useState(0);
  const [chosen, setChosen] = useState<View | null>(null);
  const view: View = chosen ?? (phoneVisitor ? "phone" : "web");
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

  // 지금 무대 높이(--scene-h)를 잰다. 도구 줄의 아래 바깥 여백으로 써서, 무대가 떠날 때 도구 줄도 같이 떠나게 한다.
  // 웹·폰을 바꾸면 높이가 달라지므로 다시 잰다. 무대의 크기와 자리는 CSS에서만 정한다(재는 값에 따라 흔들리지 않게).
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
    <div ref={root} className="showcase wrap" data-view={view} data-still={still || undefined}
      style={{ "--steps": steps.length } as CSSProperties}>
      <div className="showcase-toolbar">
        <div className="showcase-view" role="group" aria-label="예시 화면">
          <button type="button" aria-pressed={view === "web"} onClick={() => setChosen("web")}>
            <Monitor size={16} aria-hidden="true" />웹 화면
          </button>
          <button type="button" aria-pressed={view === "phone"} onClick={() => setChosen("phone")}>
            <Smartphone size={16} aria-hidden="true" />폰 화면<small>PWA</small>
          </button>
        </div>
        <p className="showcase-progress" aria-hidden="true">
          <span><b>{active + 1}</b> / {steps.length} · {steps[active]?.label}</span>
          <span className="showcase-bars">
            {steps.map((step, i) => <span key={step.id} data-on={i <= active || undefined} />)}
          </span>
        </p>
      </div>
      {steps.map((step, index) => {
        const on = index === active;
        return (
          <Fragment key={step.id}>
            <section id={step.id} className="showcase-copy" aria-labelledby={`${step.id}-title`} data-step={index}
              data-active={on || undefined} style={{ "--row": index + 1 } as CSSProperties} onFocus={() => setActive(index)}>
              <div className="section-copy feature-copy">{step.copy}</div>
            </section>
            <div className="showcase-scene" data-for={step.id} data-device={view} data-active={on || undefined}
              onFocus={() => setActive(index)}>
              <FeatureVideo key={view} {...(view === "phone" ? step.phone : step.video)} device={view} active={!pinned || on} />
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}
