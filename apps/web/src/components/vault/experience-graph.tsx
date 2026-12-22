"use client";

import { ArrowLeft, Crosshair, Maximize, Minus, Plus, RotateCcw, Settings2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { useCopy, useDisplayPreference } from "@/components/display-preferences";
import { Button, Chip, LinkButton } from "@/components/ui";
import { useResumeRecord } from "@/lib/resume-store";
import { bankCards, CARD_KIND_LABEL } from "@/lib/vault-items";
import { useItemsSnapshot } from "@/lib/vault-store";
import {
  ALPHA_MIN,
  buildGraph,
  createSimulation,
  DEFAULT_GRAPH_SETTINGS,
  filterGraph,
  fitView,
  GRAPH_STORAGE_KEY,
  localGraph,
  neighborsOf,
  radiusOf,
  readGraphSettings,
  serializeGraphSettings,
  SETTING_RANGES,
  settleSimulation,
  stepSimulation,
  type GraphKind,
  type GraphSettings,
  type Simulation,
} from "@/lib/vault-graph";

const KIND_LABEL: Record<GraphKind, [string, string]> = { ...CARD_KIND_LABEL, tag: ["태그", "Tag"] };
const KIND_ORDER: GraphKind[] = ["career", "project", "activity", "skill", "trait", "tag"];
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 4;
const DRAG_SLOP = 3;

type MenuItem = { label: string; run: () => void };

// --- 설정 저장소(이 브라우저). 검색어는 저장하지 않는다 --------------------------------

const listeners = new Set<() => void>();
let memory: GraphSettings | null = null;

function readStored(): GraphSettings {
  if (!memory) {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(GRAPH_STORAGE_KEY);
    } catch {
      raw = null;
    }
    memory = readGraphSettings(raw);
  }
  return memory;
}

function saveStored(next: GraphSettings) {
  memory = next;
  try {
    window.localStorage.setItem(GRAPH_STORAGE_KEY, serializeGraphSettings(next));
  } catch {
    // 저장할 수 없으면 이 화면에서만 쓴다
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const serverSettings = () => DEFAULT_GRAPH_SETTINGS;

/**
 * 경험 그래프(옵시디언 그래프 보기처럼). 점은 보관함 카드와 태그, 선은 기술 이름·태그로 이어진 관계다.
 * - 많이 이어진 점이 크다. 마우스를 올리면 이어진 점만 밝히고 나머지는 흐리게 한다.
 * - 휠로 확대·축소, 바탕을 끌어 이동, 점을 끌면 이어진 점이 따라온다(놓으면 다시 자리를 잡는다).
 * - 점을 누르면 오른쪽에 내용과 이어진 항목을 보여 주고, 그 점 둘레만 볼 수 있다(로컬 그래프).
 * - 설정: 필터(검색·태그·연결 없는 점), 그룹 색, 표시(이름이 보이는 배율·점 크기·선 굵기), 힘(네 가지).
 * 좌표는 프레임마다 React를 거치지 않고 DOM에 바로 쓴다. '동작 줄이기'를 켜면 움직임 없이 한 번에 자리를 잡는다.
 */
export function ExperienceGraph() {
  const t = useCopy();
  const reduceMotion = useDisplayPreference("reduceMotion");
  const { record } = useResumeRecord();
  const itemSnap = useItemsSnapshot();
  const cards = useMemo(() => bankCards(record, itemSnap.value), [record, itemSnap.value]);

  const stored = useSyncExternalStore(subscribe, readStored, serverSettings);
  const [query, setQuery] = useState("");
  const settings: GraphSettings = useMemo(() => ({ ...stored, query }), [stored, query]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [local, setLocal] = useState({ on: false, depth: 1 });
  const [menu, setMenu] = useState<{ x: number; y: number; label: string; items: MenuItem[] } | null>(null);
  const router = useRouter();

  const graph = useMemo(() => buildGraph(cards, { tags: settings.tags }), [cards, settings.tags]);
  const filtered = useMemo(() => filterGraph(graph, { query, orphans: settings.orphans }), [graph, query, settings.orphans]);
  const shown = useMemo(
    () => (local.on && selected ? localGraph(filtered, selected, local.depth) : filtered),
    [filtered, local.on, local.depth, selected],
  );
  const byId = useMemo(() => new Map(shown.nodes.map((node) => [node.id, node])), [shown]);
  const current = selected ? byId.get(selected) ?? null : null;
  const linked = useMemo(() => (current ? neighborsOf(shown, current.id) : new Map<string, string>()), [shown, current]);

  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const viewportRef = useRef<SVGGElement>(null);
  const nodeEls = useRef(new Map<string, SVGGElement>());
  const edgeEls = useRef(new Map<string, SVGLineElement>());
  const simRef = useRef<Simulation | null>(null);
  const viewRef = useRef({ k: 1, x: 0, y: 0 });
  const sizeRef = useRef({ width: 0, height: 0 });
  const frameRef = useRef(0);
  const touchedRef = useRef(false);
  const fittedRef = useRef(false);
  const optionsRef = useRef({ settings, reduceMotion, selected });
  const dragRef = useRef<{ id: string | null; x: number; y: number; moved: boolean; viewX: number; viewY: number } | null>(null);
  const hoverRef = useRef<string | null>(null);

  useEffect(() => {
    optionsRef.current = { settings, reduceMotion, selected };
  });

  function writeView() {
    const { k, x, y } = viewRef.current;
    viewportRef.current?.setAttribute("transform", `translate(${x},${y}) scale(${k})`);
    const fade = optionsRef.current.settings.textFade;
    svgRef.current?.style.setProperty("--graph-text", String(Math.min(1, Math.max(0, (k - fade + 0.15) / 0.3))));
  }

  function writePositions() {
    const sim = simRef.current;
    if (!sim) return;
    for (const node of sim.nodes) nodeEls.current.get(node.id)?.setAttribute("transform", `translate(${node.x},${node.y})`);
    for (const { source, target } of sim.edges) {
      const line = edgeEls.current.get(`${source.id}|${target.id}`);
      if (!line) continue;
      line.setAttribute("x1", String(source.x));
      line.setAttribute("y1", String(source.y));
      line.setAttribute("x2", String(target.x));
      line.setAttribute("y2", String(target.y));
    }
  }

  function fit() {
    const sim = simRef.current;
    const { width, height } = sizeRef.current;
    if (!sim || !width || !height) return;
    viewRef.current = fitView(sim.nodes, width, height);
    writeView();
  }

  function tick() {
    const sim = simRef.current;
    if (!sim) { frameRef.current = 0; return; }
    if (optionsRef.current.reduceMotion && sim.alphaTarget === 0) {
      // 첫 화면은 '동작 줄이기' 값을 읽기 전에 그려질 수 있다. 켜져 있으면 남은 움직임 없이 바로 자리를 잡는다
      frameRef.current = 0;
      kick();
      return;
    }
    const alpha = stepSimulation(sim, optionsRef.current.settings);
    writePositions();
    if (!fittedRef.current && !touchedRef.current && alpha < 0.08) {
      fittedRef.current = true;
      fit();
    }
    frameRef.current = alpha >= ALPHA_MIN || sim.alphaTarget > 0 ? requestAnimationFrame(tick) : 0;
  }

  function kick() {
    const sim = simRef.current;
    if (!sim) return;
    if (optionsRef.current.reduceMotion && sim.alphaTarget === 0) {
      settleSimulation(sim, optionsRef.current.settings);
      writePositions();
      if (!touchedRef.current) fit();
      return;
    }
    if (!frameRef.current) frameRef.current = requestAnimationFrame(tick);
  }

  /** 마우스를 올리거나 고른 점: 그 점과 이어진 점·선만 밝힌다. */
  function applyFocus() {
    const id = hoverRef.current ?? optionsRef.current.selected;
    const svg = svgRef.current;
    const sim = simRef.current;
    if (!svg || !sim) return;
    const near = new Set<string>();
    if (id) {
      near.add(id);
      for (const { source, target } of sim.edges) {
        if (source.id === id) near.add(target.id);
        if (target.id === id) near.add(source.id);
      }
    }
    svg.toggleAttribute("data-focus", Boolean(id) && near.size > 0);
    for (const [nodeId, el] of nodeEls.current) el.toggleAttribute("data-near", near.has(nodeId));
    for (const { source, target } of sim.edges) {
      edgeEls.current.get(`${source.id}|${target.id}`)?.toggleAttribute("data-near", source.id === id || target.id === id);
    }
  }

  function zoomAt(factor: number, px: number, py: number) {
    const view = viewRef.current;
    const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.k * factor));
    viewRef.current = { k, x: px - ((px - view.x) / view.k) * k, y: py - ((py - view.y) / view.k) * k };
    touchedRef.current = true;
    writeView();
  }

  function zoomCenter(factor: number) {
    zoomAt(factor, sizeRef.current.width / 2, sizeRef.current.height / 2);
  }

  function pan(dx: number, dy: number) {
    viewRef.current = { ...viewRef.current, x: viewRef.current.x + dx, y: viewRef.current.y + dy };
    touchedRef.current = true;
    writeView();
  }

  function toGraph(clientX: number, clientY: number) {
    const rect = svgRef.current!.getBoundingClientRect();
    const { k, x, y } = viewRef.current;
    return { x: (clientX - rect.left - x) / k, y: (clientY - rect.top - y) / k };
  }

  // 그래프가 바뀌면 시뮬레이션을 새로 만든다(있던 점은 자리를 지킨다). 그리기 전에 자리를 써서 깜빡임을 막는다.
  useLayoutEffect(() => {
    simRef.current = createSimulation(shown, { nodeSize: settings.nodeSize }, simRef.current ?? undefined);
    writePositions();
    writeView();
    applyFocus();
    kick();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 시뮬레이션은 그래프와 점 크기가 바뀔 때만 새로 만든다
  }, [shown, settings.nodeSize]);

  // 힘을 바꾸면 다시 데운다
  useEffect(() => {
    const sim = simRef.current;
    if (!sim) return;
    sim.alpha = Math.max(sim.alpha, 0.5);
    kick();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 힘 설정이 바뀔 때만
  }, [settings.center, settings.repel, settings.link, settings.distance]);

  // 이름이 보이는 배율을 바꾸면 다시 쓰고, 고른 점이 바뀌면 다시 밝힌다
  useEffect(() => {
    writeView();
  }, [settings.textFade]);

  useEffect(() => {
    applyFocus();
  }, [selected, shown]);

  // 화면 크기: 처음에는 가운데에 놓고, 사용자가 움직이기 전에는 크기가 바뀌면 다시 맞춘다
  useEffect(() => {
    const box = containerRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const first = !sizeRef.current.width;
      sizeRef.current = { width, height };
      if (touchedRef.current) return;
      if (first && !fittedRef.current) {
        viewRef.current = { k: 1, x: width / 2, y: height / 2 };
        writeView();
      } else {
        fit();
      }
    });
    observer.observe(box);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 한 번만 붙인다
  }, []);

  // 휠 확대·축소(마우스 자리를 중심으로). 페이지가 같이 스크롤되지 않게 passive: false
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = svg.getBoundingClientRect();
      zoomAt(Math.exp(-event.deltaY * 0.0015), event.clientX - rect.left, event.clientY - rect.top);
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 한 번만 붙인다
  }, []);

  // 떠날 때 애니메이션을 멈춘다. 번호를 0으로 되돌려야 다시 붙을 때(개발 모드의 두 번 실행 포함) 루프가 다시 돈다.
  useEffect(() => () => {
    cancelAnimationFrame(frameRef.current);
    frameRef.current = 0;
  }, []);

  function onPointerDown(event: React.PointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    const nodeEl = (event.target as Element).closest("[data-node]");
    const id = nodeEl?.getAttribute("data-node") ?? null;
    dragRef.current = { id, x: event.clientX, y: event.clientY, moved: false, viewX: viewRef.current.x, viewY: viewRef.current.y };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent<SVGSVGElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_SLOP) return;
    drag.moved = true;
    if (drag.id) {
      const node = simRef.current?.nodes.find((n) => n.id === drag.id);
      if (!node || !simRef.current) return;
      const point = toGraph(event.clientX, event.clientY);
      node.fx = point.x;
      node.fy = point.y;
      simRef.current.alphaTarget = 0.3;
      hoverRef.current = drag.id;
      applyFocus();
      kick();
      if (optionsRef.current.reduceMotion) writePositions();
    } else {
      viewRef.current = { ...viewRef.current, x: drag.viewX + dx, y: drag.viewY + dy };
      touchedRef.current = true;
      writeView();
    }
  }

  function onPointerUp() {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    const sim = simRef.current;
    if (drag.id && sim) {
      const node = sim.nodes.find((n) => n.id === drag.id);
      if (node) { node.fx = null; node.fy = null; }
      sim.alphaTarget = 0;
      if (drag.moved) kick();
    }
    if (!drag.moved) setSelected(drag.id === selected ? null : drag.id);
  }

  /** 우클릭(또는 메뉴 키·Shift+F10): 점 위면 그 점의 메뉴, 바탕이면 화면 메뉴. 브라우저 기본 메뉴는 막는다. */
  function onContextMenu(event: React.MouseEvent<SVGSVGElement>) {
    event.preventDefault();
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) return;
    const nodeEl = (event.target as Element).closest("[data-node]");
    const nodeId = nodeEl?.getAttribute("data-node") ?? null;
    let { clientX, clientY } = event;
    if (nodeEl && event.button === 0 && clientX === 0 && clientY === 0) {
      // 키보드로 연 메뉴: 점의 자리에 띄운다
      const rect = nodeEl.getBoundingClientRect();
      clientX = rect.left + rect.width / 2;
      clientY = rect.top + rect.height / 2;
    }
    dragRef.current = null;
    setMenu({ x: clientX - box.left, y: clientY - box.top, label: (nodeId && byId.get(nodeId)?.label) || t("그래프", "Graph"), items: menuItems(nodeId) });
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    const step = event.shiftKey ? 120 : 40;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[event.key]) { event.preventDefault(); pan(...moves[event.key]); return; }
    if (event.key === "+" || event.key === "=") { event.preventDefault(); zoomCenter(1.25); }
    if (event.key === "-" || event.key === "_") { event.preventDefault(); zoomCenter(0.8); }
    if (event.key === "0") { event.preventDefault(); touchedRef.current = false; fit(); }
  }

  function update(patch: Partial<GraphSettings>) {
    saveStored({ ...stored, ...patch });
  }

  function menuItems(nodeId: string | null): MenuItem[] {
    const node = nodeId ? byId.get(nodeId) : undefined;
    if (!node) {
      return [
        { label: t("화면에 맞추기", "Fit to screen"), run: () => { touchedRef.current = false; fit(); } },
        { label: t("확대", "Zoom in"), run: () => zoomCenter(1.25) },
        { label: t("축소", "Zoom out"), run: () => zoomCenter(0.8) },
        ...(local.on ? [{ label: t("전체 그래프 보기", "Show the whole graph"), run: () => setLocal((value) => ({ ...value, on: false })) }] : []),
        { label: t("그래프 설정 열기", "Open graph settings"), run: () => setSettingsOpen(true) },
      ];
    }
    const items: MenuItem[] = [
      { label: selected === node.id ? t("선택 해제", "Deselect") : t("내용과 이어진 항목 보기", "Show details and links"), run: () => setSelected(selected === node.id ? null : node.id) },
      { label: t("이 점 둘레만 보기", "Show only around this node"), run: () => { setSelected(node.id); setLocal((value) => ({ ...value, on: true })); } },
    ];
    if (node.kind === "tag") {
      items.push({ label: t("이 태그로 찾기", "Search this tag"), run: () => { setQuery(node.label.replace(/^#/, "")); setLocal((value) => ({ ...value, on: false })); } });
    }
    if (node.card) {
      const card = node.card;
      const href = card.source === "bank" ? `/vault?edit=${card.id}` : `/dashboard#entry-${card.id}`;
      items.push({ label: card.source === "bank" ? t("보관함에서 수정", "Edit in library") : t("이력서에서 수정", "Edit in résumé"), run: () => router.push(href, { scroll: false }) });
    }
    return items;
  }

  const nodeCount = shown.nodes.length;
  const edgeCount = shown.edges.length;
  const empty = cards.length === 0;
  const editHref = current?.card ? (current.card.source === "bank" ? `/vault?edit=${current.card.id}` : `/dashboard#entry-${current.card.id}`) : null;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-3 border-b border-rule pb-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <LinkButton variant="quiet" size="sm" href="/vault" className="-ml-2.5">
            <ArrowLeft size={16} aria-hidden="true" />
            {t("경험 보관함", "Experience library")}
          </LinkButton>
          <h1 className="mt-1 text-[1.75rem] font-semibold leading-tight tracking-[-0.01em]">{t("경험 그래프", "Experience graph")}</h1>
          <p className="mt-1 text-sm text-ink-soft" aria-live="polite">
            {t(`점 ${nodeCount}개 · 선 ${edgeCount}개`, `${nodeCount} nodes · ${edgeCount} links`)}
            {local.on && current && t(` · ‘${current.label}’ 둘레 ${local.depth}걸음`, ` · ${local.depth} step(s) around “${current.label}”`)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="graph-search" className="sr-only">{t("그래프 검색", "Search the graph")}</label>
          <input
            id="graph-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("제목·내용·태그로 찾기", "Find by title, text or tag")}
            className="h-9 w-64 rounded-control border border-rule-strong bg-sheet px-3 text-sm placeholder:text-ink-faint focus:border-ink"
          />
          <Button aria-expanded={settingsOpen} aria-controls="graph-settings" onClick={() => setSettingsOpen((open) => !open)}>
            <Settings2 size={16} aria-hidden="true" />
            {t("그래프 설정", "Graph settings")}
          </Button>
        </div>
      </header>

      <div className="flex flex-col gap-4 lg:flex-row">
        <div className="relative min-w-0 flex-1">
          <div
            ref={containerRef}
            tabIndex={0}
            role="group"
            aria-label={t("경험 그래프", "Experience graph")}
            aria-describedby="graph-help"
            onKeyDown={onKeyDown}
            className="relative h-[min(72dvh,760px)] min-h-[420px] overflow-hidden rounded-sheet border border-rule bg-sheet focus-visible:border-ink"
          >
            <svg
              ref={svgRef}
              className="graph-canvas h-full w-full touch-none select-none"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onContextMenu={onContextMenu}
            >
              <g ref={viewportRef}>
                <g aria-hidden="true">
                  {shown.edges.map((edge) => (
                    <line
                      key={`${edge.source}|${edge.target}`}
                      ref={(el) => { if (el) edgeEls.current.set(`${edge.source}|${edge.target}`, el); else edgeEls.current.delete(`${edge.source}|${edge.target}`); }}
                      className="gedge"
                      strokeWidth={settings.lineWidth}
                    />
                  ))}
                </g>
                {shown.nodes.map((node) => {
                  const r = radiusOf(node.degree, settings.nodeSize);
                  const color = settings.groups ? `var(--graph-${node.kind})` : "var(--color-ink-faint)";
                  return (
                    <g
                      key={node.id}
                      ref={(el) => { if (el) nodeEls.current.set(node.id, el); else nodeEls.current.delete(node.id); }}
                      data-node={node.id}
                      className="gnode"
                      role="button"
                      tabIndex={0}
                      aria-pressed={selected === node.id}
                      aria-label={t(
                        `${node.label}, ${KIND_LABEL[node.kind][0]}, 연결 ${node.degree}개`,
                        `${node.label}, ${KIND_LABEL[node.kind][1]}, ${node.degree} links`,
                      )}
                      onPointerEnter={() => { hoverRef.current = node.id; applyFocus(); }}
                      onPointerLeave={() => { if (!dragRef.current?.id) { hoverRef.current = null; applyFocus(); } }}
                      onFocus={() => { hoverRef.current = node.id; applyFocus(); }}
                      onBlur={() => { hoverRef.current = null; applyFocus(); }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setSelected(selected === node.id ? null : node.id);
                        }
                      }}
                    >
                      <circle r={r} fill={node.kind === "tag" ? "var(--color-sheet)" : color} stroke={color} strokeWidth={node.kind === "tag" ? 2 : 0} />
                      {selected === node.id && <circle r={r + 5} fill="none" stroke="var(--color-accent)" strokeWidth={2.5} />}
                      <text className="glabel" y={r + 12} textAnchor="middle">{node.label}</text>
                    </g>
                  );
                })}
              </g>
            </svg>

            {empty && (
              <div className="absolute inset-0 grid place-items-center p-6 text-center">
                <div className="flex max-w-sm flex-col items-center gap-3">
                  <p className="text-ink-soft">{t("아직 그릴 경험이 없어요. 보관함에 활동·기술을 넣으면 점과 선으로 이어져요.", "Nothing to draw yet. Add activities and skills to your library and they'll appear here, linked.")}</p>
                  <LinkButton variant="primary" href="/vault?add=activity">{t("활동 추가", "Add activity")}</LinkButton>
                </div>
              </div>
            )}
            {!empty && nodeCount === 0 && (
              <p role="status" className="absolute inset-x-0 top-6 text-center text-sm text-ink-soft">{t("검색과 맞는 점이 없어요.", "No nodes match.")}</p>
            )}

            <div className="absolute bottom-3 right-3 flex flex-col gap-1.5">
              <Button variant="secondary" size="icon" aria-label={t("확대", "Zoom in")} onClick={() => zoomCenter(1.25)}><Plus size={16} aria-hidden="true" /></Button>
              <Button variant="secondary" size="icon" aria-label={t("축소", "Zoom out")} onClick={() => zoomCenter(0.8)}><Minus size={16} aria-hidden="true" /></Button>
              <Button variant="secondary" size="icon" aria-label={t("화면에 맞추기", "Fit to screen")} onClick={() => { touchedRef.current = false; fit(); }}><Maximize size={16} aria-hidden="true" /></Button>
            </div>

            <ul aria-label={t("점 색", "Node colours")} className="pointer-events-none absolute bottom-3 left-3 flex max-w-[70%] flex-wrap gap-x-3 gap-y-1 rounded-control bg-sheet/90 px-2.5 py-1.5 text-2xs text-ink-soft">
              {KIND_ORDER.filter((kind) => kind !== "tag" || settings.tags).map((kind) => (
                <li key={kind} className="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="inline-block h-2.5 w-2.5 rounded-full"
                    style={kind === "tag" ? { border: `2px solid ${settings.groups ? "var(--graph-tag)" : "var(--color-ink-faint)"}` } : { background: settings.groups ? `var(--graph-${kind})` : "var(--color-ink-faint)" }}
                  />
                  {t(...KIND_LABEL[kind])}
                </li>
              ))}
              <li>{t("· 크기 = 연결 수", "· size = links")}</li>
            </ul>

            {menu && (
              <GraphContextMenu
                key={`${menu.x}|${menu.y}|${menu.label}`}
                x={menu.x}
                y={menu.y}
                container={containerRef}
                label={menu.label}
                items={menu.items}
                onClose={() => setMenu(null)}
              />
            )}

            {settingsOpen && (
              <GraphSettingsPanel settings={settings} onChange={update} onReset={() => saveStored({ ...DEFAULT_GRAPH_SETTINGS })} onClose={() => setSettingsOpen(false)} />
            )}
          </div>
          <p id="graph-help" className="mt-2 text-2xs text-ink-soft">
            {t(
              "휠이나 +·− 버튼으로 확대하고, 바탕을 끌어 움직여요. 점을 끌면 이어진 점이 따라와요. 점을 누르면 내용과 이어진 항목을 보여 줘요. 그래프에 초점이 있을 때 화살표 키로 움직이고(Shift는 빠르게), +·−로 확대, 0으로 화면에 맞춰요.",
              "Zoom with the wheel or the +/− buttons and drag the background to move. Drag a node and its links follow. Select a node to see its details and links. With the graph focused, use the arrow keys to move (Shift for faster), +/− to zoom and 0 to fit.",
            )}
          </p>
        </div>

        {current && (
          <aside aria-label={t("고른 점", "Selected node")} className="sheet flex w-full shrink-0 flex-col gap-4 self-start p-4 lg:w-80">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-2xs text-ink-soft">{t(...KIND_LABEL[current.kind])}</p>
                <h2 className="break-words text-lg font-semibold leading-snug">{current.label}</h2>
                {current.card?.subtitle && <p className="text-sm text-ink-soft">{current.card.subtitle}</p>}
                {current.card?.period && <p className="text-2xs text-ink-faint">{current.card.period}</p>}
              </div>
              <Button variant="quiet" size="icon-sm" aria-label={t("닫기", "Close")} onClick={() => setSelected(null)}>
                <X size={16} aria-hidden="true" />
              </Button>
            </div>
            {current.card && (current.card.text || current.card.action || current.card.result) && (
              <p className="line-clamp-6 font-serif text-sm leading-relaxed text-ink-soft">
                {[current.card.text, current.card.action, current.card.result].filter(Boolean).join(" · ")}
              </p>
            )}
            {current.card && current.card.tags.length > 0 && (
              <p className="flex flex-wrap gap-1">{current.card.tags.map((tag) => <Chip key={tag}>#{tag}</Chip>)}</p>
            )}

            <div className="flex flex-col gap-2 rounded-control bg-desk/70 p-3">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={local.on} onChange={(event) => setLocal((value) => ({ ...value, on: event.target.checked }))} />
                {t("이 점 둘레만 보기", "Show only around this node")}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <span className="text-ink-soft">{t("걸음", "Depth")}</span>
                <input
                  type="range" min={1} max={3} step={1} value={local.depth}
                  onChange={(event) => setLocal((value) => ({ ...value, depth: Number(event.target.value) }))}
                  aria-valuetext={t(`${local.depth}걸음`, `${local.depth} step(s)`)}
                  className="flex-1"
                />
                <span className="w-4 text-right tabular-nums">{local.depth}</span>
              </label>
            </div>

            <section aria-labelledby="graph-linked-title" className="flex flex-col gap-2">
              <h3 id="graph-linked-title" className="text-sm font-semibold">{t(`이어진 항목 ${linked.size}개`, `${linked.size} linked`)}</h3>
              {linked.size === 0 ? (
                <p className="text-sm text-ink-soft">{t("이어진 항목이 없어요. 태그나 기술 이름을 넣으면 이어져요.", "No links yet. Add tags or skill names to connect it.")}</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {[...linked].map(([id, via]) => {
                    const other = byId.get(id);
                    if (!other) return null;
                    return (
                      <li key={id}>
                        <Button variant="secondary" size="block" className="w-full" onClick={() => setSelected(id)}>
                          <span className="min-w-0 truncate">{other.label}</span>
                          {via !== other.label && <span className="shrink-0 text-2xs text-ink-soft">{via}</span>}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <div className="flex flex-wrap gap-2">
              {editHref && (
                <LinkButton href={editHref} scroll={false}>{current.card?.source === "bank" ? t("보관함에서 수정", "Edit in library") : t("이력서에서 수정", "Edit in résumé")}</LinkButton>
              )}
              {current.kind === "tag" && (
                <Button onClick={() => { setQuery(current.label.replace(/^#/, "")); setLocal((value) => ({ ...value, on: false })); }}>
                  <Crosshair size={16} aria-hidden="true" />
                  {t("이 태그로 찾기", "Search this tag")}
                </Button>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

function GraphSettingsPanel({ settings, onChange, onReset, onClose }: {
  settings: GraphSettings;
  onChange: (patch: Partial<GraphSettings>) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const t = useCopy();
  const slider = (key: keyof typeof SETTING_RANGES, label: string) => {
    const [min, max, step] = SETTING_RANGES[key];
    const value = settings[key];
    return (
      <label className="flex flex-col gap-1 text-sm">
        <span className="flex justify-between gap-2"><span>{label}</span><span className="tabular-nums text-ink-soft">{Number(value.toFixed(2))}</span></span>
        <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange({ [key]: Number(event.target.value) })} />
      </label>
    );
  };
  const check = (key: "tags" | "orphans" | "groups", label: string) => (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={settings[key]} onChange={(event) => onChange({ [key]: event.target.checked })} />
      {label}
    </label>
  );
  return (
    // 아래쪽 확대·축소 버튼을 가리지 않게 높이를 남긴다
    <section id="graph-settings" aria-label={t("그래프 설정", "Graph settings")} className="absolute right-3 top-3 flex max-h-[calc(100%-10rem)] w-72 flex-col gap-4 overflow-y-auto rounded-sheet border border-rule bg-sheet p-4 shadow-lg">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{t("그래프 설정", "Graph settings")}</h2>
        <Button variant="quiet" size="icon-sm" aria-label={t("설정 닫기", "Close settings")} onClick={onClose}><X size={16} aria-hidden="true" /></Button>
      </div>
      <SettingsGroup title={t("필터", "Filters")}>
        {check("tags", t("태그를 점으로 보이기", "Show tags as nodes"))}
        {check("orphans", t("연결 없는 점 보이기", "Show orphans"))}
      </SettingsGroup>
      <SettingsGroup title={t("그룹", "Groups")}>
        {check("groups", t("종류별 색으로 나누기", "Colour by kind"))}
      </SettingsGroup>
      <SettingsGroup title={t("표시", "Display")}>
        {slider("textFade", t("이름이 보이는 확대 배율", "Text fade threshold"))}
        {slider("nodeSize", t("점 크기", "Node size"))}
        {slider("lineWidth", t("선 굵기", "Link thickness"))}
      </SettingsGroup>
      <SettingsGroup title={t("힘", "Forces")}>
        {slider("center", t("가운데로 모으는 힘", "Center force"))}
        {slider("repel", t("밀어내는 힘", "Repel force"))}
        {slider("link", t("선이 당기는 힘", "Link force"))}
        {slider("distance", t("선 길이", "Link distance"))}
      </SettingsGroup>
      <Button onClick={onReset}>
        <RotateCcw size={16} aria-hidden="true" />
        {t("기본값으로 되돌리기", "Restore defaults")}
      </Button>
    </section>
  );
}

function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2.5 border-t border-rule pt-3">
      <legend className="pr-2 text-2xs font-semibold uppercase tracking-wide text-ink-soft">{title}</legend>
      {children}
    </fieldset>
  );
}

/** 우클릭 메뉴. 화살표·Home·End로 옮기고 Enter로 고르며, Esc나 바깥을 누르면 닫는다. 컨테이너 안에 머물도록 자리를 맞춘다. */
function GraphContextMenu({ x, y, container, label, items, onClose }: {
  x: number;
  y: number;
  container: React.RefObject<HTMLDivElement | null>;
  label: string;
  items: MenuItem[];
  onClose: () => void;
}) {
  const t = useCopy();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const menu = ref.current;
    const box = container.current?.getBoundingClientRect();
    if (!menu || !box) return;
    setPos({
      left: Math.max(4, Math.min(x, box.width - menu.offsetWidth - 4)),
      top: Math.max(4, Math.min(y, box.height - menu.offsetHeight - 4)),
    });
    menu.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
  }, [x, y, container]);

  useEffect(() => {
    const onOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) onClose();
    };
    document.addEventListener("pointerdown", onOutside, true);
    return () => document.removeEventListener("pointerdown", onOutside, true);
  }, [onClose]);

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const buttons = [...(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const index = buttons.indexOf(document.activeElement as HTMLElement);
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); containerFocus(); return; }
    if (event.key === "Tab") { event.preventDefault(); onClose(); return; }
    const move: Record<string, number> = { ArrowDown: (index + 1) % buttons.length, ArrowUp: (index - 1 + buttons.length) % buttons.length, Home: 0, End: buttons.length - 1 };
    if (event.key in move) { event.preventDefault(); buttons[move[event.key]]?.focus(); }
  }
  function containerFocus() {
    container.current?.focus({ preventScroll: true });
  }

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={t(`${label} 메뉴`, `${label} menu`)}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
      style={{ left: pos.left, top: pos.top }}
      className="absolute z-10 flex min-w-48 max-w-64 flex-col rounded-sheet border border-rule bg-sheet p-1 shadow-lg"
    >
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          onClick={() => { onClose(); item.run(); }}
          className="rounded-control px-3 py-2 text-left text-sm hover:bg-desk focus-visible:bg-desk"
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
