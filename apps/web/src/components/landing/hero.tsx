"use client";

import { Pause, Pencil, Play } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { useDisplayPreference } from "@/components/display-preferences";
import { sites } from "@/lib/job-sites";
import { FeatureVideo } from "./feature-video";
import { SiteOrbit } from "./site-orbit";

const GENERIC = "지원";
const WORDS = [GENERIC, ...sites.map((site) => site.name)];
const ROTATE_MS = 2600;

function subscribeMotion(notify: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

/** 시스템 설정이나 앱의 '동작 줄이기'가 켜져 있으면 저절로 움직이는 효과를 끈다(마우스를 따라가는 빛은 그대로). */
function useStill() {
  const system = useSyncExternalStore(subscribeMotion, () => window.matchMedia("(prefers-reduced-motion: reduce)").matches, () => false);
  const app = useDisplayPreference("reduceMotion");
  return system || app;
}

/**
 * 첫 화면(화면 높이만큼). 바탕에서 채용 사이트 타일이 제목 둘레를 회전목마처럼 돈다(three.js, SiteOrbit).
 * 가운데 큰 제목의 '지원' 자리에 사이트 이름이 차례로 들어가고, 타일이나 사이트 목록에서 고르면 그 이름으로 멈춘다.
 * WebGL을 쓸 수 없으면 흐르는 사이트 띠(2D)로 바꾼다. 작성 영상은 첫 화면 바로 아래에 둔다.
 */
export function LandingHero() {
  const still = useStill();
  const [word, setWord] = useState({ index: 0, previous: -1 });
  const [picked, setPicked] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [mode, setMode] = useState<"orbit" | "strip">("orbit");
  const copy = useRef<HTMLDivElement>(null);
  const rotating = !still && !paused && picked === null;

  useEffect(() => {
    if (!rotating) return;
    const timer = window.setInterval(() => {
      setWord(({ index }) => ({ index: (index + 1) % WORDS.length, previous: index }));
    }, ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [rotating]);

  function pick(id: string) {
    if (picked === id) { setPicked(null); return; }
    const index = WORDS.indexOf(sites.find(site => site.id === id)?.name ?? GENERIC);
    setPicked(id);
    setWord(current => current.index === index ? current : { index, previous: current.index });
  }
  const fallBack = useCallback(() => setMode("strip"), []);
  const togglePause = () => setPaused(value => !value);

  return (
    <>
      <section className="landing-hero" aria-labelledby="hero-title" data-mode={mode}>
        {mode === "orbit" && <SiteOrbit picked={picked} paused={paused} still={still} onPick={pick} onUnavailable={fallBack} safeArea={copy} />}
        <div className="hero-center wrap" ref={copy}>
          <p className="product-label"><span className="label-rule" aria-hidden="true" /> 이력서 · 자기소개서 작성 도구</p>
          <h1 id="hero-title">
            <span className="sr-only">한 번 쓴 내 이력, 지원 양식에 맞게. 이력서와 자기소개서 자동 작성 도구 intro</span>
            <span aria-hidden="true">한 번 쓴 내 이력,<br /><Swap word={word} /> 양식에 맞게.</span>
          </h1>
          <p className="hero-intro">이력서는 Intro에 한 번 작성하세요. 로그인한 채용 지원서를 연결하면 버튼 한 번으로 내 경험과 지원 동기를 각 문항에 채워요.</p>
          <div className="hero-actions">
            <Link href="/dashboard" className="primary-action"><Pencil size={17} aria-hidden="true" />내 이력서 작성하기</Link>
            <Link href="/guide" className="secondary-action">사용 방법 보기</Link>
          </div>
          <p className="hero-note">회원가입 없이 바로 써 볼 수 있어요</p>
          {mode === "strip" && <SiteStrip picked={picked} onPick={pick} paused={paused} still={still} onPause={togglePause} />}
        </div>
        {mode === "orbit" && (
          <>
            {/* 3D 장면은 화면 읽기에서 숨기므로, 같은 일을 하는 사이트 버튼을 둔다(키보드로 들어오면 보인다) */}
            <SiteButtons picked={picked} onPick={pick} />
            {!still && (
              <button type="button" className="hero-motion hero-motion-corner" onClick={togglePause} aria-label={paused ? "움직임 다시 켜기" : "움직임 멈추기"}>
                {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
              </button>
            )}
          </>
        )}
      </section>
      <div className="hero-video wrap">
        <TiltFrame still={still}>
          <FeatureVideo id="how" className="workflow-video" priority src="/media/resume-workflow.mp4" poster="/media/resume-workflow.webp" width={960} height={640}
            name="작성 과정 영상" caption="같은 경험이 경력형의 두 입력칸과 자소서형의 한 문항에 들어가는 과정"
            description="영상 내용: 원본에 적어 둔 인턴 경험이 경력형 양식에서는 담당 업무와 주요 성과 두 칸에 나뉘어 들어가고, 문항형 양식에서는 한 문항의 답으로 합쳐지는 과정을 보여 줍니다." />
        </TiltFrame>
      </div>
    </>
  );
}

const STRIP_TITLE = "이 채용 사이트의 지원 양식에 맞춰 채워요";

/** 3D 장면과 같은 일을 하는 사이트 버튼(평소에는 숨기고, 키보드로 들어오면 첫 화면 아래에 보인다). */
function SiteButtons({ picked, onPick }: { picked: string | null; onPick: (id: string) => void }) {
  return (
    <div className="hero-sites-a11y" role="group" aria-label={STRIP_TITLE}>
      <ul>
        {sites.map(site => (
          <li key={site.id}>
            <button type="button" aria-pressed={picked === site.id} onClick={() => onPick(site.id)}>{site.name}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 바뀌는 단어. 지금 단어만 자리를 차지하고, 너비는 단어에 맞춰 부드럽게 늘고 준다. */
function Swap({ word }: { word: { index: number; previous: number } }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const fit = () => {
      const current = box.querySelector<HTMLElement>('[data-state="on"]');
      if (current) box.style.width = `${current.offsetWidth}px`;
    };
    fit();
    const resizer = new ResizeObserver(fit);
    if (box.parentElement) resizer.observe(box.parentElement);
    void document.fonts?.ready.then(fit);
    return () => resizer.disconnect();
  }, [word.index]);
  return (
    <span ref={ref} className="hero-swap">
      {WORDS.map((text, index) => (
        <em key={text} data-state={index === word.index ? "on" : index === word.previous ? "out" : "wait"}>{text}</em>
      ))}
    </span>
  );
}

/** WebGL을 못 쓸 때의 2D 사이트 띠. 흘러가다가 마우스를 올리거나 키보드로 들어오면 멈춘다. */
function SiteStrip({ picked, onPick, paused, still, onPause }: { picked: string | null; onPick: (id: string) => void; paused: boolean; still: boolean; onPause: () => void }) {
  const list = (copy: boolean) => (
    <ul aria-hidden={copy || undefined}>
      {sites.map((site) => (
        <li key={site.id}>
          <button type="button" tabIndex={copy ? -1 : undefined} aria-pressed={copy ? undefined : picked === site.id} onClick={() => onPick(site.id)}>
            {site.name}
          </button>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="hero-sites" data-paused={paused || undefined}>
      <p id="hero-sites-title">{STRIP_TITLE}</p>
      <div className="hero-sites-row">
        <div className="hero-marquee" role="group" aria-labelledby="hero-sites-title">
          {list(false)}
          {list(true)}
        </div>
        {!still && (
          <button type="button" className="hero-motion" onClick={onPause} aria-label={paused ? "움직임 다시 켜기" : "움직임 멈추기"}>
            {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
          </button>
        )}
      </div>
    </div>
  );
}

/** 아래에서 비스듬히 누워 있던 화면이 스크롤하면 바로 서고, 마우스를 따라 살짝 기운다. */
function TiltFrame({ still, children }: { still: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frameElement = ref.current;
    if (!frameElement || still) return;
    const el = frameElement;
    let frame = 0, px = 0, py = 0;
    const update = () => {
      frame = 0;
      const rect = el.getBoundingClientRect();
      const view = window.innerHeight || 1;
      const progress = Math.min(1, Math.max(0, (view - rect.top) / (view * 0.7)));
      el.style.setProperty("--rise", (1 - progress).toFixed(3));
      el.style.setProperty("--tilt-x", py.toFixed(3));
      el.style.setProperty("--tilt-y", px.toFixed(3));
    };
    const request = () => { if (!frame) frame = requestAnimationFrame(update); };
    const onMove = (event: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      px = (event.clientX - rect.left) / rect.width - 0.5;
      py = (event.clientY - rect.top) / rect.height - 0.5;
      request();
    };
    const onLeave = () => { px = 0; py = 0; request(); };
    update();
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", request);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", request);
      window.removeEventListener("resize", request);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      for (const name of ["--rise", "--tilt-x", "--tilt-y"]) el.style.removeProperty(name);
    };
  }, [still]);
  return <div ref={ref} className="hero-tilt" data-still={still || undefined}>{children}</div>;
}
