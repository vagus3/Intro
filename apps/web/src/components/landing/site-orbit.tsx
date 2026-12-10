"use client";

import { useEffect, useRef, type RefObject } from "react";

import { sites } from "@/lib/job-sites";

/**
 * 첫 화면 바탕의 3D 회전목마(three.js). 채용 사이트 이름 타일이 제목 둘레의 기울어진 궤도 세 개를 돈다.
 * 안쪽은 한국, 가운데는 일본, 바깥은 글로벌 사이트이고 궤도마다 속도·방향이 다르다.
 *
 * - 타일은 늘 정면을 보고, 앞에 오면 크고 선명하게, 뒤로 가면 작고 흐리게. 제목·버튼 뒤를 지날 때는 더 흐리게.
 * - 마우스를 움직이면 장면이 살짝 기울고, 타일에 올리면 그 타일이 커지고 궤도가 느려진다. 누르면 onPick.
 *   끌면 직접 돌리고, 놓으면 조금 더 돌다가 멈춘다.
 * - 색은 테마 변수에서 읽는다(시스템 설정의 배경색을 따름). 설정이 바뀌면 타일을 다시 그린다.
 * - still(동작 줄이기)이면 저절로 돌지 않고, paused면 멈춘다. 화면 밖이거나 탭이 숨으면 그리지 않는다.
 * - three는 첫 화면을 그린 뒤 따로 불러온다. WebGL을 못 쓰면 onUnavailable을 불러 2D 띠로 바꾼다.
 * - 실제 로고는 각 회사 상표라 쓰지 않고 이름 타일로 그린다. 사용을 허락받은 로고는
 *   public/brand/sites/<id>.svg에 두고 아래 LICENSED_LOGOS에 id를 더하면 그 그림을 쓴다.
 */

/** 사용을 허락받아 public/brand/sites/<id>.svg에 둔 로고. 비어 있으면 모두 이름 타일. */
const LICENSED_LOGOS = new Set<string>([]);

type Props = {
  picked: string | null;
  paused: boolean;
  still: boolean;
  onPick: (id: string) => void;
  onUnavailable: () => void;
  /** 제목·버튼 영역. 타일이 이 뒤를 지나면 흐리게 해서 글이 잘 읽히게 한다. */
  safeArea: RefObject<HTMLElement | null>;
};

const RINGS = [
  { country: "kr", label: "한국", radius: 4.5, tilt: 0.26, roll: -0.07, speed: 0.11 },
  { country: "jp", label: "일본", radius: 5.8, tilt: 0.33, roll: 0.06, speed: -0.075 },
  { country: "global", label: "글로벌", radius: 7.1, tilt: 0.21, roll: -0.03, speed: 0.055 },
] as const;

const TILE_W = 512, TILE_H = 208;
const BASE_SCALE = 1.3;

type Colors = { sheet: string; rule: string; ruleStrong: string; ink: string; inkSoft: string; accent: string; wash: string };

function readColors(element: HTMLElement): Colors {
  const style = getComputedStyle(element);
  const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    sheet: read("--color-sheet", "#ffffff"),
    rule: read("--color-rule", "#dce2eb"),
    ruleStrong: read("--color-rule-strong", "#bdc7d7"),
    ink: read("--color-ink", "#17243a"),
    inkSoft: read("--color-ink-soft", "#4b5a73"),
    accent: read("--color-accent", "#344dbe"),
    wash: read("--color-accent-wash", "#e9edfb"),
  };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 이름 타일 한 장(또는 허락받은 로고 그림)을 캔버스에 그린다. */
function drawTile(canvas: HTMLCanvasElement, name: string, country: string, colors: Colors, picked: boolean, logo: HTMLImageElement | null) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  canvas.width = TILE_W; canvas.height = TILE_H;
  ctx.clearRect(0, 0, TILE_W, TILE_H);
  const x = 18, y = 14, w = TILE_W - 36, h = TILE_H - 44, r = 40;
  ctx.save();
  ctx.shadowColor = "rgba(23, 36, 58, 0.16)";
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 10;
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = picked ? colors.wash : colors.sheet;
  ctx.fill();
  ctx.restore();
  roundRect(ctx, x, y, w, h, r);
  ctx.lineWidth = picked ? 6 : 3;
  ctx.strokeStyle = picked ? colors.accent : colors.rule;
  ctx.stroke();
  const family = '"IBM Plex Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
  if (logo) {
    const fit = Math.min((w - 80) / logo.width, (h - 64) / logo.height);
    ctx.drawImage(logo, TILE_W / 2 - (logo.width * fit) / 2, y + 22, logo.width * fit, logo.height * fit);
  } else {
    let size = 66;
    ctx.font = `700 ${size}px ${family}`;
    while (ctx.measureText(name).width > w - 72 && size > 36) { size -= 4; ctx.font = `700 ${size}px ${family}`; }
    ctx.fillStyle = picked ? colors.accent : colors.ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(name, TILE_W / 2, y + h / 2 - 16);
  }
  ctx.font = `600 30px ${family}`;
  ctx.fillStyle = colors.inkSoft;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(country, TILE_W / 2, y + h - 34);
}

export function SiteOrbit({ picked, paused, still, onPick, onUnavailable, safeArea }: Props) {
  const host = useRef<HTMLDivElement>(null);
  // 그리기 고리(requestAnimationFrame)가 늘 최신 값을 보게 ref에 둔다.
  const live = useRef({ picked, paused, still, onPick, onUnavailable });
  const api = useRef<{ refresh: () => void } | null>(null);

  useEffect(() => {
    live.current = { picked, paused, still, onPick, onUnavailable };
    api.current?.refresh();
  }, [picked, paused, still, onPick, onUnavailable]);

  useEffect(() => {
    let disposed = false;
    let teardown = () => {};

    async function start() {
      const element = host.current;
      if (!element) return;
      let THREE: typeof import("three");
      try {
        THREE = await import("three");
      } catch {
        live.current.onUnavailable();
        return;
      }
      if (disposed) return;
      let renderer: import("three").WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
      } catch {
        live.current.onUnavailable();
        return;
      }
      const canvas = renderer.domElement;
      canvas.className = "hero-orbit-canvas";
      element.appendChild(canvas);
      renderer.setClearColor(0x000000, 0);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
      camera.position.set(0, 3, 13);
      camera.lookAt(0, 0, 0);
      const world = new THREE.Group();
      scene.add(world);

      let colors = readColors(element);
      const lineMaterials: import("three").LineBasicMaterial[] = [];
      type Tile = {
        id: string; name: string; country: string; sprite: import("three").Sprite;
        canvas: HTMLCanvasElement; texture: import("three").CanvasTexture; material: import("three").SpriteMaterial;
        logo: HTMLImageElement | null; opacity: number; scale: number;
      };
      const tiles: Tile[] = [];
      const spinners: { group: import("three").Group; speed: number }[] = [];

      for (const ring of RINGS) {
        const pivot = new THREE.Group();
        pivot.rotation.set(ring.tilt, 0, ring.roll);
        world.add(pivot);
        const points = new THREE.EllipseCurve(0, 0, ring.radius, ring.radius).getPoints(160).map(p => new THREE.Vector3(p.x, 0, p.y));
        const lineMaterial = new THREE.LineBasicMaterial({ color: colors.ruleStrong, transparent: true, opacity: 0.55 });
        lineMaterials.push(lineMaterial);
        pivot.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), lineMaterial));
        const spinner = new THREE.Group();
        pivot.add(spinner);
        spinners.push({ group: spinner, speed: ring.speed });
        const members = sites.filter(site => site.country === ring.country);
        members.forEach((site, index) => {
          const tileCanvas = document.createElement("canvas");
          const texture = new THREE.CanvasTexture(tileCanvas);
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = 4;
          const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
          const sprite = new THREE.Sprite(material);
          const angle = (index / members.length) * Math.PI * 2 + ring.radius;
          sprite.position.set(ring.radius * Math.cos(angle), 0, ring.radius * Math.sin(angle));
          sprite.scale.set(BASE_SCALE, (BASE_SCALE * TILE_H) / TILE_W, 1);
          sprite.userData.id = site.id;
          spinner.add(sprite);
          tiles.push({ id: site.id, name: site.name, country: ring.label, sprite, canvas: tileCanvas, texture, material, logo: null, opacity: 0, scale: 1 });
        });
      }

      const paint = () => {
        for (const tile of tiles) {
          drawTile(tile.canvas, tile.name, tile.country, colors, live.current.picked === tile.id, tile.logo);
          tile.texture.needsUpdate = true;
        }
        for (const material of lineMaterials) material.color.set(colors.ruleStrong);
      };
      paint();
      void document.fonts?.load('700 66px "IBM Plex Sans KR"').then(() => { if (!disposed) { paint(); wake(); } }).catch(() => {});
      // 허락받은 로고가 있으면 이름 대신 그 그림을 쓴다
      for (const tile of tiles.filter(item => LICENSED_LOGOS.has(item.id))) {
        const image = new Image();
        image.onload = () => { if (!disposed) { tile.logo = image; paint(); wake(); } };
        image.src = `/brand/sites/${tile.id}.svg`;
      }

      // 크기
      let width = 1, height = 1, tileFactor = 1;
      const resize = () => {
        const rect = element.getBoundingClientRect();
        width = Math.max(1, rect.width); height = Math.max(1, rect.height);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, width < 700 ? 1.5 : 1.75));
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        // 세로 화면일수록 위에서 더 내려다봐서 궤도가 둥글게 보이게 한다
        const portrait = Math.min(1, Math.max(0, (1.3 - camera.aspect) / 0.8));
        camera.position.set(0, 3 + portrait * 4.5, 13 - portrait * 1.6);
        camera.lookAt(0, 0, 0);
        camera.updateProjectionMatrix();
        // 가운데 궤도가 화면 너비에 맞게 전체를 줄이고(좁은 화면), 세로 화면에서는 앞뒤로 늘려 위아래를 채운다.
        // 타일은 덜 줄여서 이름이 읽히게 한다.
        const halfWidth = camera.position.length() * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
        const scale = Math.min(1, halfWidth / RINGS[1].radius);
        world.scale.set(scale, scale, scale * (1 + portrait * 1.7));
        tileFactor = scale < 1 ? Math.min(2.6, 0.8 / scale) : 1;
        wake();
      };

      // 입력
      const pointer = { x: 0, y: 0, inside: false };
      const raycaster = new THREE.Raycaster();
      const ndc = new THREE.Vector2();
      let hovered: Tile | null = null;
      let drag: { x: number; time: number; moved: number; id: number } | null = null;
      let velocity = 0;
      const tilt = { x: 0, y: 0 };

      const hit = (clientX: number, clientY: number): Tile | null => {
        const rect = canvas.getBoundingClientRect();
        ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
        const found = raycaster.intersectObjects(tiles.map(tile => tile.sprite), false)
          .find(entry => (tiles.find(tile => tile.sprite === entry.object)?.opacity ?? 0) > 0.45);
        return found ? tiles.find(tile => tile.sprite === found.object) ?? null : null;
      };
      const onMove = (event: PointerEvent) => {
        const rect = canvas.getBoundingClientRect();
        pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
        pointer.inside = true;
        if (drag) {
          const dx = event.clientX - drag.x;
          const now = performance.now();
          const dt = Math.max(16, now - drag.time) / 1000;
          const step = dx * 0.0055;
          for (const spinner of spinners) spinner.group.rotation.y += step;
          velocity = step / dt;
          drag.moved += Math.abs(dx);
          drag.x = event.clientX; drag.time = now;
        }
        hovered = drag && drag.moved > 6 ? null : hit(event.clientX, event.clientY);
        canvas.style.cursor = hovered ? "pointer" : "";
        wake();
      };
      const onLeave = () => { pointer.inside = false; hovered = null; canvas.style.cursor = ""; wake(); };
      const onDown = (event: PointerEvent) => {
        if (event.button !== 0) return;
        drag = { x: event.clientX, time: performance.now(), moved: 0, id: event.pointerId };
        velocity = 0;
      };
      const onUp = (event: PointerEvent) => {
        if (!drag) return;
        const clicked = drag.moved <= 6 ? hit(event.clientX, event.clientY) : null;
        if (live.current.still) velocity = 0;
        drag = null;
        if (clicked) live.current.onPick(clicked.id);
        wake();
      };
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerleave", onLeave);
      canvas.addEventListener("pointerdown", onDown);
      window.addEventListener("pointerup", onUp);

      // 그리기
      let frame = 0, last = performance.now(), visible = true;
      const projected = new THREE.Vector3();
      const cameraSpace = new THREE.Vector3();
      function render(now: number) {
        frame = 0;
        if (!visible || document.hidden) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const { still: calm, paused: stopped, picked: chosen } = live.current;
        const moving = !calm && !stopped;
        if (moving && !drag) {
          const slow = hovered ? 0.25 : 1;
          for (const spinner of spinners) spinner.group.rotation.y += spinner.speed * slow * dt;
        }
        if (!drag && Math.abs(velocity) > 0.001 && !calm) {
          for (const spinner of spinners) spinner.group.rotation.y += velocity * dt;
          velocity *= Math.pow(0.05, dt);
        } else if (!drag) velocity = 0;
        // 마우스 쪽으로 살짝 기울기(움직임을 줄였으면 하지 않음)
        const targetX = !calm && pointer.inside ? pointer.y * 0.07 : 0;
        const targetY = !calm && pointer.inside ? pointer.x * 0.12 : 0;
        tilt.x += (targetX - tilt.x) * 0.08;
        tilt.y += (targetY - tilt.y) * 0.08;
        world.rotation.set(tilt.x, tilt.y, 0);
        world.updateMatrixWorld();

        const safe = safeArea.current?.getBoundingClientRect();
        const box = canvas.getBoundingClientRect();
        let settling = Math.abs(targetX - tilt.x) > 0.0005 || Math.abs(targetY - tilt.y) > 0.0005;
        for (const tile of tiles) {
          tile.sprite.getWorldPosition(projected);
          cameraSpace.copy(projected).applyMatrix4(camera.matrixWorldInverse);
          // 카메라에서 가까울수록 선명하게(앞쪽 1, 뒤쪽 0.32)
          const depth = Math.min(1, Math.max(0, (-cameraSpace.z - 6.5) / 13));
          let target = 1 - depth * 0.68;
          projected.project(camera);
          const sx = box.left + ((projected.x + 1) / 2) * box.width;
          const sy = box.top + ((1 - projected.y) / 2) * box.height;
          if (safe && sx > safe.left - 32 && sx < safe.right + 32 && sy > safe.top - 24 && sy < safe.bottom + 24) target *= 0.22;
          if (tile === hovered) target = 1;
          if (chosen === tile.id) target = Math.max(target, 0.9);
          const scaleTarget = tile === hovered ? 1.16 : chosen === tile.id ? 1.08 : 1;
          tile.opacity += (target - tile.opacity) * 0.12;
          tile.scale += (scaleTarget - tile.scale) * 0.15;
          if (Math.abs(target - tile.opacity) > 0.004 || Math.abs(scaleTarget - tile.scale) > 0.002) settling = true;
          tile.material.opacity = tile.opacity;
          const size = BASE_SCALE * tileFactor * tile.scale;
          tile.sprite.scale.set(size, (size * TILE_H) / TILE_W, 1);
        }
        renderer.render(scene, camera);
        if (moving || drag || Math.abs(velocity) > 0.001 || settling) frame = requestAnimationFrame(render);
      }
      function wake() {
        if (!frame && visible && !disposed) { last = performance.now(); frame = requestAnimationFrame(render); }
      }

      const resizer = new ResizeObserver(resize);
      resizer.observe(element);
      const watcher = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) wake(); else { cancelAnimationFrame(frame); frame = 0; }
      });
      watcher.observe(element);
      const onVisibility = () => { if (!document.hidden) wake(); };
      document.addEventListener("visibilitychange", onVisibility);
      // 시스템 설정(배경색 등)이 바뀌면 다음 장면에서 색을 다시 읽는다
      const onTheme = () => requestAnimationFrame(() => { colors = readColors(element); paint(); wake(); });
      window.addEventListener("intro-display-change", onTheme);
      let lastPicked = live.current.picked;
      api.current = {
        refresh: () => {
          if (live.current.picked !== lastPicked) { lastPicked = live.current.picked; paint(); }
          wake();
        },
      };
      resize();
      element.dataset.ready = "true";

      teardown = () => {
        cancelAnimationFrame(frame);
        resizer.disconnect();
        watcher.disconnect();
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("intro-display-change", onTheme);
        window.removeEventListener("pointerup", onUp);
        canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerleave", onLeave);
        canvas.removeEventListener("pointerdown", onDown);
        for (const tile of tiles) { tile.texture.dispose(); tile.material.dispose(); }
        scene.traverse(object => {
          if (object instanceof THREE.LineLoop) { object.geometry.dispose(); (object.material as import("three").Material).dispose(); }
        });
        renderer.dispose();
        canvas.remove();
        api.current = null;
        delete element.dataset.ready;
      };
    }

    // 첫 화면 글자를 먼저 그린 뒤 three를 불러온다
    const idle = window.requestIdleCallback ?? ((callback: () => void) => window.setTimeout(callback, 120));
    const handle = idle(() => { void start(); });
    return () => {
      disposed = true;
      if (window.cancelIdleCallback && typeof handle === "number") window.cancelIdleCallback(handle);
      teardown();
    };
  }, [safeArea]);

  return <div ref={host} className="hero-orbit" aria-hidden="true" data-paused={paused || undefined} data-still={still || undefined} />;
}
