"use client";

import clsx from "clsx";
import { Check } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { useCopy, useDisplayPreference } from "@/components/display-preferences";
import { Chip } from "@/components/ui";
import { SECTION_LABEL, SECTION_ORDER, sectionOf, type SectionKey } from "@/lib/vault-board";
import { graphLinks, mapHeight, mapHeightFor, neighbors, nodeWidth, seedNodes, stepGraph, type GraphLink, type GraphNode, type GraphPointer } from "@/lib/vault-graph";
import type { BankCard } from "@/lib/vault-items";
import type { CardHit } from "@/lib/vault-match";

import { HitChips, useCardLabels } from "./board-view";

/** 이보다 좁은 화면에서는 지도를 줄이지 않고 옆으로 넘겨 본다. 휴대폰 너비는 그대로 맞추고 높이를 키운다(mapHeightFor). */
const MIN_WIDTH = 320;
/** 사용자가 손대지 않는데도 이만큼 움직이면(너무 빽빽해 자리가 나지 않을 때) 멈춘다. 60fps로 약 15초. */
const FRAME_BUDGET = 900;
/** 이만큼 움직여야 끌기로 본다. 그보다 적으면 누르기(미리 보기)다. */
const DRAG_SLOP = 4;
const QUIET_ENERGY = 0.01;

type Sim = { nodes: GraphNode[]; links: GraphLink[]; width: number; height: number };

type Props = {
  cards: BankCard[];
  selected: string[];
  onToggle: (ref: string) => void;
  hits: ReadonlyMap<string, CardHit[]>;
};

const CORNER: Record<SectionKey, string> = {
  experience: "left-3 top-2",
  activity: "right-3 top-2 text-right",
  skill: "bottom-2 left-3",
  trait: "bottom-2 right-3 text-right",
};

const linkKey = (link: GraphLink) => `${link.source}|${link.target}`;

/** 좌표를 DOM에 바로 쓴다. React 상태를 거치지 않아 프레임마다 다시 그리지 않는다. */
function writePositions(state: Sim, nodeEls: ReadonlyMap<string, HTMLElement>, lineEls: ReadonlyMap<string, SVGLineElement>) {
  const at = new Map(state.nodes.map(node => [node.ref, node]));
  for (const node of state.nodes) {
    const element = nodeEls.get(node.ref);
    if (element) element.style.transform = `translate3d(${(node.x - node.w / 2).toFixed(1)}px, ${(node.y - node.h / 2).toFixed(1)}px, 0)`;
  }
  for (const link of state.links) {
    const line = lineEls.get(linkKey(link));
    const a = at.get(link.source);
    const b = at.get(link.target);
    if (!line || !a || !b) continue;
    line.setAttribute("x1", a.x.toFixed(1));
    line.setAttribute("y1", a.y.toFixed(1));
    line.setAttribute("x2", b.x.toFixed(1));
    line.setAttribute("y2", b.y.toFixed(1));
  }
}

/** '동작 줄이기'일 때: 그리기 전에 자리를 끝까지 잡는다. */
function settleNow(state: Sim) {
  for (let step = 0; step < 900; step++) {
    const energy = stepGraph(state.nodes, state.links, { width: state.width, height: state.height, pointer: null, held: null, hovered: null });
    if (step > 30 && energy < QUIET_ENERGY) break;
  }
}

/**
 * 경험 지도: 카드를 네 구역의 노드로 놓고, 기술 이름·같은 태그로 이어진 카드를 선으로 잇는다.
 * 노드는 vault-graph.ts의 stepGraph로 움직이고, 좌표는 React를 거치지 않고 DOM에 바로 쓴다(프레임마다 다시 그리지 않게).
 * 마우스가 다가오면 노드가 비켜나고, 끌어서 옮길 수 있다. 앱의 '동작 줄이기'를 켜면 자리를 미리 잡아 두고 움직이지 않는다.
 */
export function ExperienceMap({ cards, selected, onToggle, hits }: Props) {
  const t = useCopy();
  const labels = useCardLabels();
  const reduceMotion = useDisplayPreference("reduceMotion");

  const frameRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const nodeEls = useRef(new Map<string, HTMLButtonElement>());
  const lineEls = useRef(new Map<string, SVGLineElement>());
  const sim = useRef<Sim | null>(null);
  const pointer = useRef<(GraphPointer & { time: number }) | null>(null);
  const held = useRef<string | null>(null);
  const hovered = useRef<string | null>(null);
  const press = useRef<{ ref: string; x: number; y: number; dragged: boolean } | null>(null);
  const frame = useRef(0);
  const quiet = useRef(0);
  const budget = useRef(0);
  const still = useRef(reduceMotion);
  const kick = useRef<() => void>(() => {});

  const [width, setWidth] = useState(0);
  const [preview, setPreview] = useState<string | null>(null);

  const links = useMemo(() => graphLinks(cards), [cards]);
  const mapWidth = Math.max(width, MIN_WIDTH);
  const height = mapHeightFor(cards, mapWidth);
  const crowded = height >= 1400 || cards.length > 60;
  const previewCard = preview ? cards.find(card => card.ref === preview) ?? null : null;
  const linked = useMemo(() => (preview ? neighbors(links, preview) : []), [links, preview]);
  const linkedRefs = useMemo(() => new Set(linked.map(entry => entry.ref)), [linked]);
  const counts = useMemo(() => {
    const out: Record<SectionKey, number> = { experience: 0, activity: 0, skill: 0, trait: 0 };
    for (const card of cards) out[sectionOf(card)] += 1;
    return out;
  }, [cards]);

  // 지도 너비: 관찰을 시작하면 한 번, 창 크기가 바뀌면 다시 알려 준다.
  useEffect(() => {
    const element = frameRef.current;
    if (!element) return;
    const observer = new ResizeObserver(entries => setWidth(Math.round(entries[0].contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // 멈출 때까지 프레임을 돌린다. 다 멈추면 쉬고, 마우스가 움직이거나 카드가 바뀌면 다시 깨운다.
  useEffect(() => {
    const tick = () => {
      frame.current = 0;
      const state = sim.current;
      if (!state || still.current) return;
      const point = pointer.current;
      if (held.current && point) {
        const node = state.nodes.find(entry => entry.ref === held.current);
        if (node) {
          node.x = point.x;
          node.y = point.y;
        }
      }
      const energy = stepGraph(state.nodes, state.links, {
        width: state.width,
        height: state.height,
        pointer: point ? { x: point.x, y: point.y, speed: point.speed } : null,
        held: held.current,
        hovered: hovered.current,
      });
      writePositions(state, nodeEls.current, lineEls.current);
      // 마우스가 멈추면 속력도 줄어든다(멈춘 마우스는 살짝만 민다).
      if (point) point.speed *= 0.85;
      quiet.current = energy < QUIET_ENERGY ? quiet.current + 1 : 0;
      budget.current += 1;
      if (!held.current && (quiet.current > 30 || budget.current > FRAME_BUDGET)) return;
      frame.current = requestAnimationFrame(tick);
    };
    kick.current = () => {
      if (still.current || !sim.current) return;
      quiet.current = 0;
      budget.current = 0;
      if (!frame.current) frame.current = requestAnimationFrame(tick);
    };
    kick.current();
    return () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      kick.current = () => {};
    };
  }, []);

  // 카드·크기가 바뀌면 노드를 다시 놓는다(있던 노드는 자리를 지킨다).
  useLayoutEffect(() => {
    if (!width) return;
    still.current = reduceMotion;
    const previous = new Map((sim.current?.nodes ?? []).map(node => [node.ref, node]));
    const state: Sim = { nodes: seedNodes(cards, mapWidth, height, previous), links, width: mapWidth, height };
    sim.current = state;
    if (reduceMotion) settleNow(state);
    writePositions(state, nodeEls.current, lineEls.current);
    kick.current();
  }, [cards, links, mapWidth, height, width, reduceMotion]);

  function local(event: ReactPointerEvent) {
    const box = mapRef.current?.getBoundingClientRect();
    return box ? { x: event.clientX - box.left, y: event.clientY - box.top } : null;
  }

  function onMove(event: ReactPointerEvent<HTMLDivElement>) {
    const pressed = press.current;
    // 손가락은 노드를 누른 채 끌 때만 지도를 움직인다(스크롤하는 손가락이 노드를 밀지 않게).
    if (event.pointerType !== "mouse" && !pressed) return;
    const at = local(event);
    if (!at) return;
    if (pressed && !pressed.dragged && Math.hypot(at.x - pressed.x, at.y - pressed.y) > DRAG_SLOP) {
      pressed.dragged = true;
      if (!still.current) held.current = pressed.ref;
    }
    if (still.current) return;
    const now = event.timeStamp;
    const last = pointer.current;
    const speed = last ? Math.hypot(at.x - last.x, at.y - last.y) / Math.max(1, now - last.time) : 0;
    pointer.current = { x: at.x, y: at.y, speed: last ? last.speed * 0.5 + speed * 0.5 : speed, time: now };
    kick.current();
  }

  function onLeave() {
    if (held.current) return;
    pointer.current = null;
    kick.current();
  }

  function onNodeDown(event: ReactPointerEvent<HTMLButtonElement>, ref: string) {
    if (event.button !== 0) return;
    const at = local(event);
    if (!at) return;
    press.current = { ref, x: at.x, y: at.y, dragged: false };
    pointer.current = { x: at.x, y: at.y, speed: 0, time: event.timeStamp };
    mapRef.current?.setPointerCapture(event.pointerId);
  }

  function onUp(event: ReactPointerEvent<HTMLDivElement>) {
    const pressed = press.current;
    press.current = null;
    held.current = null;
    if (mapRef.current?.hasPointerCapture(event.pointerId)) mapRef.current.releasePointerCapture(event.pointerId);
    if (event.pointerType !== "mouse") pointer.current = null;
    if (pressed && !pressed.dragged) setPreview(current => (current === pressed.ref ? null : pressed.ref));
    kick.current();
  }

  return (
    <div className="flex flex-col gap-4">
      <div ref={frameRef} className="overflow-x-auto rounded-sheet border border-rule bg-sheet">
        {width ? (
          <div
            ref={mapRef}
            role="group"
            aria-label={t("경험 지도", "Experience map")}
            aria-describedby="experience-map-help"
            className="relative select-none"
            style={{ width: mapWidth, height }}
            onPointerMove={onMove}
            onPointerLeave={onLeave}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          >
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-4 left-1/2 border-l border-dashed border-rule" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-4 top-[52%] border-t border-dashed border-rule" />
            {SECTION_ORDER.map(key => (
              <p key={key} aria-hidden="true" className={clsx("pointer-events-none absolute text-2xs font-semibold text-ink-faint", CORNER[key])}>
                {t(...SECTION_LABEL[key])} {counts[key]}
              </p>
            ))}
            <svg aria-hidden="true" className="pointer-events-none absolute inset-0" width={mapWidth} height={height}>
              {links.map(link => {
                const lit = preview !== null && (link.source === preview || link.target === preview);
                return (
                  <line
                    key={linkKey(link)}
                    ref={element => {
                      if (element) lineEls.current.set(linkKey(link), element);
                      else lineEls.current.delete(linkKey(link));
                    }}
                    stroke={lit ? "var(--color-accent)" : "var(--color-rule-strong)"}
                    strokeWidth={lit ? 1.75 : 1}
                    strokeOpacity={preview && !lit ? 0.45 : 1}
                  />
                );
              })}
            </svg>
            {cards.map(card => {
              const title = labels.titleOf(card);
              const isSelected = selected.includes(card.ref);
              const isHit = Boolean(hits.get(card.ref)?.length);
              const isPreview = card.ref === preview;
              const dim = preview !== null && !isPreview && !linkedRefs.has(card.ref);
              return (
                <button
                  key={card.ref}
                  type="button"
                  ref={element => {
                    if (element) nodeEls.current.set(card.ref, element);
                    else nodeEls.current.delete(card.ref);
                  }}
                  data-ref={card.ref}
                  title={title}
                  style={{ width: nodeWidth(card.title) }}
                  aria-label={`${title} · ${labels.kindOf(card)}${isSelected ? ` · ${t("고름", "Picked")}` : ""}`}
                  aria-pressed={isPreview}
                  onPointerDown={event => onNodeDown(event, card.ref)}
                  onPointerEnter={() => {
                    hovered.current = card.ref;
                  }}
                  onPointerLeave={() => {
                    if (hovered.current === card.ref) hovered.current = null;
                  }}
                  onClick={event => {
                    // 마우스 누르기는 onUp이 처리한다. 키보드(Enter·Space)만 여기서 받는다.
                    if (event.detail === 0) setPreview(current => (current === card.ref ? null : card.ref));
                  }}
                  className={clsx(
                    "absolute left-0 top-0 flex h-[34px] touch-none items-center justify-center gap-1 rounded-full border px-2.5 text-xs transition-[opacity,background-color,border-color,color] duration-150",
                    isSelected ? "border-accent bg-accent font-medium text-white" : isHit ? "border-transparent bg-mark text-ink" : "border-rule-strong bg-sheet text-ink",
                    isPreview && "ring-2 ring-ink ring-offset-1 ring-offset-sheet",
                    dim && "opacity-45",
                    !reduceMotion && "cursor-grab active:cursor-grabbing",
                  )}
                >
                  <span className="truncate">{title}</span>
                </button>
              );
            })}
            {cards.length === 0 ? (
              <p className="absolute inset-0 flex items-center justify-center text-sm text-ink-soft">{t("보여 줄 항목이 없어요.", "Nothing to show.")}</p>
            ) : null}
          </div>
        ) : (
          <div aria-hidden="true" style={{ height: mapHeight(cards.length) }} />
        )}
      </div>

      <div id="experience-map-help" className="flex flex-col gap-1.5 text-2xs text-ink-soft">
        <p>
          {t(
            "기술 이름이 글에 나오거나 같은 태그를 단 항목끼리 이어져요. 누르면 내용과 연결된 경험을 보여 줘요. 끌어서 흔들어 볼 수 있고, 놓으면 제 구역으로 돌아가요. 같은 항목은 보드에서도 볼 수 있어요.",
            "Items connect when a skill name appears in their text or they share a tag. Press one to see it and what it connects to. You can drag items around; they drift back to their corner when you let go. The board shows the same items.",
          )}
        </p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-3 w-5 rounded-full border border-accent bg-accent" />
            {t("고른 항목", "Picked")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-3 w-5 rounded-full bg-mark" />
            {t("고른 공고와 맞는 항목", "Matches the chosen posting")}
          </span>
        </p>
        {crowded ? (
          <p>{t("항목이 많아 일부가 겹칠 수 있어요. 검색으로 줄여 보거나 보드에서 보세요.", "With this many items some may overlap. Narrow them with search or use the board.")}</p>
        ) : null}
      </div>

      {previewCard ? (
        <section aria-live="polite" aria-labelledby="map-preview-title" className="sheet flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <p className="flex flex-wrap items-center gap-1.5 text-2xs text-ink-soft">
                <Chip>{labels.kindOf(previewCard)}</Chip>
                {previewCard.source === "resume" ? <Chip>{t("이력서", "Résumé")}</Chip> : null}
                {previewCard.period ? <span>{previewCard.period}</span> : null}
              </p>
              <h3 id="map-preview-title" className="font-semibold text-ink">{labels.titleOf(previewCard)}</h3>
              {labels.subtitleOf(previewCard) ? <p className="text-sm text-ink-soft">{labels.subtitleOf(previewCard)}</p> : null}
            </div>
            <button
              type="button"
              aria-pressed={selected.includes(previewCard.ref)}
              onClick={() => onToggle(previewCard.ref)}
              className={clsx(
                "inline-flex h-9 items-center gap-1.5 rounded-control border px-3.5 text-sm font-medium",
                selected.includes(previewCard.ref) ? "border-accent bg-accent-wash text-ink" : "border-rule-strong bg-sheet text-ink hover:border-ink",
              )}
            >
              {selected.includes(previewCard.ref) ? <Check size={14} aria-hidden="true" /> : null}
              {selected.includes(previewCard.ref) ? t("고름", "Picked") : t("이 항목 고르기", "Pick this item")}
            </button>
          </div>
          {previewCard.text ? <p className="prose-writing font-serif text-sm text-ink">{previewCard.text}</p> : null}
          {previewCard.tags.length ? (
            <div className="flex flex-wrap gap-1.5">
              {previewCard.tags.map(tag => <Chip key={tag}>#{tag}</Chip>)}
            </div>
          ) : null}
          <HitChips hits={hits.get(previewCard.ref)} />
          <div className="flex flex-col gap-2">
            <h4 className="text-sm font-semibold">{t("연결된 경험", "Connected")}</h4>
            {linked.length ? (
              <ul className="flex flex-wrap gap-2">
                {linked.map(entry => {
                  const card = cards.find(c => c.ref === entry.ref);
                  if (!card) return null;
                  return (
                    <li key={entry.ref}>
                      <button
                        type="button"
                        onClick={() => setPreview(entry.ref)}
                        className="inline-flex max-w-[16rem] items-center gap-1.5 rounded-full border border-rule bg-sheet px-3 py-1 text-xs hover:border-ink"
                      >
                        <span className="truncate font-medium text-ink">{labels.titleOf(card)}</span>
                        <span className="shrink-0 text-ink-soft">{entry.via}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-ink-soft">
                {t("아직 이어진 항목이 없어요. 태그를 달거나 쓴 기술 이름을 글에 적으면 이어져요.", "Nothing connects yet. Add tags or mention the skills you used.")}
              </p>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
