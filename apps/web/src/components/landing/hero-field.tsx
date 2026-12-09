"use client";

import { useEffect, useRef } from "react";

const GAP = 22;        // 점 사이 간격(px)
const BASE = 1.05;     // 평소 점 반지름
const PEAK = 3;        // 빛이 닿은 점의 최대 반지름
const RADIUS = 170;    // 빛이 닿는 거리

/**
 * 첫 화면 바탕의 점 격자. 마우스(손가락)가 지나가는 곳의 점이 커지고 강조색으로 물든다.
 * 마우스가 없을 때는 빛이 천천히 떠다닌다(still이면 떠다니지 않음).
 * 색은 CSS 변수(--field-dot, --field-glow)에서 읽어 시스템 설정의 배경색과 함께 쓴다.
 * 화면 밖으로 나가거나 탭이 숨으면 그리지 않는다.
 */
export function HeroField({ still }: { still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const host = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !host || !ctx) return;
    const base = document.createElement("canvas");
    const baseCtx = base.getContext("2d");
    if (!baseCtx) return;

    let width = 0, height = 0, ratio = 1;
    let glow = "#344dbe";
    let offsetX = 0, offsetY = 0;
    let frame = 0, last = 0, visible = true;
    const light = { x: 0, y: 0, tx: 0, ty: 0, strength: 0, target: 0, hovering: false };

    function resize() {
      const rect = host!.getBoundingClientRect();
      ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width; height = rect.height;
      for (const c of [canvas!, base]) { c.width = Math.round(width * ratio); c.height = Math.round(height * ratio); }
      const style = getComputedStyle(canvas!);
      const dot = style.getPropertyValue("--field-dot").trim() || "#bdc7d7";
      glow = style.getPropertyValue("--field-glow").trim() || glow;
      offsetX = (width % GAP) / 2 + GAP / 2; offsetY = (height % GAP) / 2 + GAP / 2;
      // 평소 점은 한 번만 그려 두고 매 장면에 붙인다
      baseCtx!.setTransform(ratio, 0, 0, ratio, 0, 0);
      baseCtx!.clearRect(0, 0, width, height);
      baseCtx!.fillStyle = dot;
      baseCtx!.globalAlpha = 0.6;
      baseCtx!.beginPath();
      for (let y = offsetY; y < height; y += GAP) for (let x = offsetX; x < width; x += GAP) {
        baseCtx!.moveTo(x + BASE, y); baseCtx!.arc(x, y, BASE, 0, Math.PI * 2);
      }
      baseCtx!.fill();
      if (!light.hovering && light.strength === 0) { light.x = light.tx = width / 2; light.y = light.ty = height * 0.4; }
      draw();
    }

    function draw() {
      ctx!.setTransform(1, 0, 0, 1, 0, 0);
      ctx!.clearRect(0, 0, canvas!.width, canvas!.height);
      ctx!.drawImage(base, 0, 0);
      if (light.strength < 0.01) return;
      ctx!.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx!.fillStyle = glow;
      const startX = offsetX + Math.max(0, Math.ceil((light.x - RADIUS - offsetX) / GAP)) * GAP;
      const startY = offsetY + Math.max(0, Math.ceil((light.y - RADIUS - offsetY) / GAP)) * GAP;
      for (let y = startY; y < Math.min(height, light.y + RADIUS); y += GAP) {
        for (let x = startX; x < Math.min(width, light.x + RADIUS); x += GAP) {
          const distance = Math.hypot(x - light.x, y - light.y);
          if (distance >= RADIUS) continue;
          const near = 1 - distance / RADIUS;
          const amount = near * near * light.strength;
          ctx!.globalAlpha = 0.12 + 0.78 * amount;
          ctx!.beginPath();
          ctx!.arc(x, y, BASE + (PEAK - BASE) * amount, 0, Math.PI * 2);
          ctx!.fill();
        }
      }
      ctx!.globalAlpha = 1;
    }

    function tick(now: number) {
      frame = 0;
      if (!visible) return;
      if (!light.hovering && !still) {
        // 마우스가 없으면 빛이 화면 가운데 위쪽을 천천히 떠다닌다
        light.tx = width * (0.5 + 0.3 * Math.sin(now / 4300));
        light.ty = height * (0.42 + 0.2 * Math.sin(now / 3100 + 1.2));
        light.target = 0.55;
      }
      if (now - last >= 30) {          // 초당 30장이면 충분하다
        last = now;
        light.x += (light.tx - light.x) * 0.16;
        light.y += (light.ty - light.y) * 0.16;
        light.strength += (light.target - light.strength) * 0.1;
        if (light.strength < 0.005 && light.target === 0) light.strength = 0;
        draw();
      }
      const settled = Math.abs(light.tx - light.x) < 0.3 && Math.abs(light.ty - light.y) < 0.3 && Math.abs(light.target - light.strength) < 0.005;
      if (!still || !settled) frame = requestAnimationFrame(tick);
    }
    const wake = () => { if (!frame && visible) frame = requestAnimationFrame(tick); };

    function onMove(event: PointerEvent) {
      const rect = host!.getBoundingClientRect();
      light.tx = event.clientX - rect.left; light.ty = event.clientY - rect.top;
      if (!light.hovering && light.strength < 0.05) { light.x = light.tx; light.y = light.ty; }
      light.hovering = true; light.target = 1;
      wake();
    }
    function onLeave() { light.hovering = false; light.target = still ? 0 : 0.55; wake(); }

    resize();
    const resizer = new ResizeObserver(resize);
    resizer.observe(host);
    const watcher = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) wake(); else { cancelAnimationFrame(frame); frame = 0; }
    });
    watcher.observe(host);
    host.addEventListener("pointermove", onMove);
    host.addEventListener("pointerleave", onLeave);
    wake();
    return () => {
      cancelAnimationFrame(frame);
      resizer.disconnect();
      watcher.disconnect();
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
    };
  }, [still]);

  return <canvas ref={ref} className="hero-field" aria-hidden="true" />;
}
