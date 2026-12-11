"use client";

import clsx from "clsx";
import { Check } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";

import { useCopy } from "@/components/display-preferences";
import { SECTION_LABEL, SECTION_ORDER, sectionOf, type SectionKey } from "@/lib/vault-board";
import { graphLinks, mapHeight, seedNodes, stepGraph, type GraphNode, type GraphPointer } from "@/lib/vault-graph";
import { CARD_KIND_LABEL, type BankCard } from "@/lib/vault-items";
import type { CardHit } from "@/lib/vault-match";

type Props = {
  cards: BankCard[];
  selected: string[];
  hits: Map<string, CardHit[]>;
  onToggle: (ref: string) => void;
};

const CORNER: Record<SectionKey, string> = {
  experience: "left-4 top-3",
  activity: "right-4 top-3 text-right",
  skill: "left-4 bottom-3",
  trait: "right-4 bottom-3 text-right",
};

const DOT: Record<SectionKey, string> = {
  experience: "bg-accent",
  activity: "bg-soon",
  skill: "bg-ink",
  trait: "bg-over",
};

/**
 * 경험 지도. 노드는 종류별 네 구역에 모이고, 이어진 경험끼리 선으로 잇는다.
 * 마우스가 다가오면 노드가 비켜나고, 끌어서 옮기면 놓았을 때 제자리로 돌아온다. 누르면 고른다.
 * 좌표는 React 상태가 아니라 DOM에 바로 쓴다(프레임마다 다시 그리지 않게).
 */
export function ExperienceMap({ cards, selected, hits, onToggle }: Props) {
  const t = useCopy();
  const box = useRef<HTMLDivElement>(null);
  const store = useRef<Map<string, GraphNode>>(new Map());
  const dragged = useRef(false);
  const links = useMemo(() => graphLinks(cards), [cards]);
  const height = mapHeight(cards.length);

  useEffect(() => {
    const root = box.current;
    if (!root) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = root.clientWidth;
    const els = new Map<string, HTMLElement>();
    root.querySelectorAll<HTMLElement>("[data-node]").forEach(el => els.set(el.dataset.node ?? "", el));
    const lines = [...root.querySelectorAll<SVGLineElement>("line[data-a]")];
    const nodes = seedNodes(cards, width, height, store.current);
    for (const node of nodes) {
      const el = els.get(node.ref);
      if (el) {
        node.w = el.offsetWidth;
        node.h = el.offsetHeight;
      }
    }
    const at = new Map(nodes.map(node => [node.ref, node]));
    store.current = at;

    let pointer: GraphPointer | null = null;
    let held: string | null = null;
    let hovered: string | null = null;
    let press: { ref: string; x: number; y: number; dx: number; dy: number } | null = null;
    let lastMove = 0;
    let frame = 0;

    const paint = () => {
      for (const node of nodes) {
        const el = els.get(node.ref);
        if (el) el.style.transform = `translate(${Math.round(node.x - node.w / 2)}px, ${Math.round(node.y - node.h / 2)}px)`;
      }
      for (const line of lines) {
        const a = at.get(line.dataset.a ?? "");
        const b = at.get(line.dataset.b ?? "");
        if (!a || !b) continue;
        line.setAttribute("x1", String(a.x));
        line.setAttribute("y1", String(a.y));
        line.setAttribute("x2", String(b.x));
        line.setAttribute("y2", String(b.y));
        const focus = held ?? hovered;
        line.classList.toggle("is-on", focus !== null && (line.dataset.a === focus || line.dataset.b === focus));
      }
      root.dataset.ready = "1";
    };
    const tick = () => {
      frame = 0;
      const energy = stepGraph(nodes, links, { width, height, pointer, held, hovered });
      paint();
      if (pointer) pointer.speed *= 0.8;
      if (energy > 0.02 || held || (pointer && pointer.speed > 0.02)) frame = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    const local = (event: PointerEvent) => {
      const rect = root.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };

    const onMove = (event: PointerEvent) => {
      const { x, y } = local(event);
      const now = event.timeStamp;
      const speed = pointer && now > lastMove ? Math.hypot(x - pointer.x, y - pointer.y) / (now - lastMove) : 0;
      lastMove = now;
      pointer = { x, y, speed: Math.max(speed, pointer?.speed ?? 0) };
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-node]") : null;
      hovered = target?.dataset.node ?? null;
      if (press && !held && Math.hypot(x - press.x, y - press.y) > 5) {
        held = press.ref;
        dragged.current = true;
        root.dataset.dragging = "1";
      }
      if (held && press) {
        const node = at.get(held);
        if (node) {
          node.x = x - press.dx;
          node.y = y - press.dy;
        }
      }
      wake();
    };
    const onDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-node]") : null;
      const node = target ? at.get(target.dataset.node ?? "") : undefined;
      if (!node || event.button !== 0) return;
      const { x, y } = local(event);
      dragged.current = false;
      press = { ref: node.ref, x, y, dx: x - node.x, dy: y - node.y };
    };
    const release = () => {
      press = null;
      held = null;
      delete root.dataset.dragging;
      wake();
    };
    const onLeave = () => {
      pointer = null;
      hovered = null;
      wake();
    };
    const observer = new ResizeObserver(() => {
      width = root.clientWidth;
      wake();
    });
    observer.observe(root);

    // 지도로 바꿨을 때 지도가 화면 아래에 걸려 있으면 보이는 곳까지 올린다(처음 한 번).
    if (!root.dataset.ready) root.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });

    if (reduced) {
      // 움직임 줄이기: 마우스에 반응하지 않고, 자리 잡은 모습만 보여 준다.
      for (let i = 0; i < 300; i++) stepGraph(nodes, links, { width, height, pointer: null, held: null, hovered: null });
      paint();
    } else {
      for (let i = 0; i < 40; i++) stepGraph(nodes, links, { width, height, pointer: null, held: null, hovered: null });
      paint();
      wake();
      root.addEventListener("pointermove", onMove);
      root.addEventListener("pointerdown", onDown);
      root.addEventListener("pointerleave", onLeave);
      window.addEventListener("pointerup", release);
      window.addEventListener("pointercancel", release);
    }
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, [cards, links, height]);

  return (
    <div className="flex flex-col gap-2">
      <div ref={box} className="vault-map sheet" style={{ height }} role="group" aria-label={t("경험 지도", "Experience map")}>
        {SECTION_ORDER.map(key => (
          <span key={key} className={clsx("pointer-events-none absolute flex items-center gap-1.5 text-sm font-semibold text-ink-soft", CORNER[key])}>
            <span className={clsx("size-2.5 rounded-full", DOT[key])} aria-hidden="true" />
            {t(SECTION_LABEL[key][0], SECTION_LABEL[key][1])}
          </span>
        ))}
        <svg className="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
          {links.map(link => (
            <line key={`${link.source}|${link.target}`} data-a={link.source} data-b={link.target} />
          ))}
        </svg>
        {cards.map(card => {
          const on = selected.includes(card.ref);
          const hit = hits.has(card.ref);
          const title = card.title.trim() || `${t("제목 없는", "Untitled")} ${t(CARD_KIND_LABEL[card.kind][0], CARD_KIND_LABEL[card.kind][1])}`;
          return (
            <button
              key={card.ref}
              type="button"
              data-node={card.ref}
              aria-pressed={on}
              title={title}
              onClick={() => {
                if (dragged.current) {
                  dragged.current = false;
                  return;
                }
                onToggle(card.ref);
              }}
              className={clsx(
                "vault-node",
                on ? "border-accent bg-accent text-white" : hit ? "border-accent bg-mark text-ink" : "border-rule-strong bg-sheet text-ink",
              )}
            >
              {on ? <Check size={14} aria-hidden="true" className="shrink-0" /> : <span className={clsx("size-2.5 shrink-0 rounded-full", DOT[sectionOf(card)])} aria-hidden="true" />}
              <span className="truncate">{title}</span>
            </button>
          );
        })}
      </div>
      <p className="text-sm text-ink-soft">
        {t(
          "누르면 고르고, 끌면 옮겨져요. 선은 같은 기술이나 태그로 이어진 경험이에요.",
          "Click to pick, drag to move. Lines connect experiences that share a skill or tag.",
        )}
      </p>
    </div>
  );
}
