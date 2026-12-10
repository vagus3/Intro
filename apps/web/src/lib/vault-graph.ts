/**
 * 경험 그래프: 옵시디언 그래프 보기처럼 보관함 카드와 태그를 점으로, 이어진 관계를 선으로 그린다.
 * 순수 모듈이다(노드 테스트 대상). 화면(experience-graph.tsx)은 프레임마다 stepSimulation을 부르고,
 * 바뀐 좌표를 DOM에 바로 쓴다.
 *
 * - 점: 카드(경력·프로젝트·활동·기술·성격)와 태그. 연결이 많을수록 크게 그린다.
 * - 선: (1) 기술 이름이 다른 카드 글에 나오면 기술—카드,
 *       (2) 태그를 보이면 카드—태그, 숨기면 같은 태그를 가진 카드끼리.
 * - 힘(d3-force와 같은 방식): 가운데로 모으기, 서로 밀어내기, 선으로 당기기(잇는 거리), 겹치지 않기.
 *   알파가 식으면 멈추고, 끌거나 설정을 바꾸면 다시 데운다. 난수를 쓰지 않아 같은 입력이면 같은 그림이다.
 */
import { normalizeSkill, type BankCard, type CardKind } from "./vault-items.ts";

export type GraphKind = CardKind | "tag";
export type GraphNodeData = { id: string; label: string; kind: GraphKind; card: BankCard | null; degree: number };
export type GraphEdge = { source: string; target: string; via: string };
export type Graph = { nodes: GraphNodeData[]; edges: GraphEdge[] };

export type GraphSettings = {
  /** 필터: 검색(제목·내용·태그), 태그 점 보이기, 연결 없는 점 보이기. */
  query: string;
  tags: boolean;
  orphans: boolean;
  /** 그룹: 종류별 색. */
  groups: boolean;
  /** 표시: 이 확대 배율부터 이름을 보인다, 점 크기 배율, 선 굵기. */
  textFade: number;
  nodeSize: number;
  lineWidth: number;
  /** 힘: 가운데로, 밀어내기, 선 당기기, 잇는 거리. */
  center: number;
  repel: number;
  link: number;
  distance: number;
};

export const DEFAULT_GRAPH_SETTINGS: GraphSettings = {
  query: "",
  tags: true,
  orphans: true,
  groups: true,
  textFade: 0.9,
  nodeSize: 1,
  lineWidth: 1,
  center: 0.05,
  repel: 260,
  link: 0.7,
  distance: 70,
};

/** 설정 칸의 범위(슬라이더). 저장된 값도 이 범위로 자른다. */
export const SETTING_RANGES = {
  textFade: [0.3, 2, 0.05],
  nodeSize: [0.5, 2.5, 0.1],
  lineWidth: [0.5, 4, 0.25],
  center: [0, 0.2, 0.01],
  repel: [0, 800, 10],
  link: [0, 1, 0.05],
  distance: [20, 220, 5],
} as const satisfies Record<string, readonly [number, number, number]>;

export const GRAPH_STORAGE_KEY = "intro.vault.graph.v1";

/** 저장된 설정을 관대하게 읽는다. 모르는 값은 기본값, 숫자는 범위 안으로. 검색어는 저장하지 않는다. */
export function readGraphSettings(raw: string | null): GraphSettings {
  const out: GraphSettings = { ...DEFAULT_GRAPH_SETTINGS };
  let parsed: Record<string, unknown> = {};
  try {
    const value = JSON.parse(raw || "{}");
    if (value && typeof value === "object") parsed = value as Record<string, unknown>;
  } catch {
    return out;
  }
  for (const key of ["tags", "orphans", "groups"] as const) {
    if (typeof parsed[key] === "boolean") out[key] = parsed[key] as boolean;
  }
  for (const [key, [min, max]] of Object.entries(SETTING_RANGES) as [keyof typeof SETTING_RANGES, readonly [number, number, number]][]) {
    const value = parsed[key];
    if (typeof value === "number" && Number.isFinite(value)) out[key] = Math.min(max, Math.max(min, value));
  }
  return out;
}

export function serializeGraphSettings(settings: GraphSettings): string {
  const { query: _query, ...rest } = settings;
  return JSON.stringify(rest);
}

function cardWords(card: BankCard): string {
  return normalizeSkill([card.title, card.subtitle, card.text, card.action, card.result, card.tags.join(" ")].join(" "));
}

function foldTag(tag: string): string {
  return tag.normalize("NFKC").toLowerCase().trim();
}

/** 카드와(보이면) 태그로 그래프를 만든다. 같은 쌍은 한 번만 잇는다. */
export function buildGraph(cards: readonly BankCard[], options: { tags: boolean }): Graph {
  const nodes = new Map<string, GraphNodeData>();
  const edges: GraphEdge[] = [];
  const seen = new Set<string>();
  const link = (a: string, b: string, via: string) => {
    if (a === b) return;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ source: a, target: b, via });
  };

  for (const card of cards) nodes.set(card.ref, { id: card.ref, label: card.title.trim() || card.subtitle.trim(), kind: card.kind, card, degree: 0 });

  const others = cards.filter(card => card.kind !== "skill");
  for (const skill of cards.filter(card => card.kind === "skill")) {
    const key = normalizeSkill(skill.title);
    if (!key) continue;
    for (const other of others) {
      const mentioned = key.length >= 3 ? cardWords(other).includes(key) : other.tags.some(tag => normalizeSkill(tag) === key);
      if (mentioned) link(skill.ref, other.ref, skill.title.trim());
    }
  }

  const byTag = new Map<string, { label: string; refs: string[] }>();
  for (const card of cards) {
    for (const tag of card.tags) {
      const key = foldTag(tag);
      if (!key) continue;
      const entry = byTag.get(key) ?? { label: tag.trim(), refs: [] };
      if (!entry.refs.includes(card.ref)) entry.refs.push(card.ref);
      byTag.set(key, entry);
    }
  }
  for (const [key, { label, refs }] of byTag) {
    if (options.tags) {
      const id = `tag:${key}`;
      nodes.set(id, { id, label: `#${label}`, kind: "tag", card: null, degree: 0 });
      for (const ref of refs) link(ref, id, `#${label}`);
    } else {
      for (let i = 0; i < refs.length; i++) for (let j = i + 1; j < refs.length; j++) link(refs[i], refs[j], `#${label}`);
    }
  }

  for (const edge of edges) {
    nodes.get(edge.source)!.degree += 1;
    nodes.get(edge.target)!.degree += 1;
  }
  return { nodes: [...nodes.values()], edges };
}

function keep(graph: Graph, ids: Set<string>): Graph {
  const edges = graph.edges.filter(edge => ids.has(edge.source) && ids.has(edge.target));
  return { nodes: graph.nodes.filter(node => ids.has(node.id)), edges };
}

/** 검색어가 들어 있는 점만(제목·내용·태그, 띄어쓰기·대소문자 무시). 연결 없는 점을 숨기면 그것도 뺀다. */
export function filterGraph(graph: Graph, options: { query: string; orphans: boolean }): Graph {
  const query = foldTag(options.query).replace(/\s+/g, "");
  const ids = new Set(
    graph.nodes
      .filter(node => {
        if (!query) return true;
        const card = node.card;
        const text = card ? [card.title, card.subtitle, card.text, card.action, card.result, card.tags.join(" ")].join(" ") : node.label;
        return foldTag(text).replace(/\s+/g, "").includes(query);
      })
      .map(node => node.id),
  );
  let result = keep(graph, ids);
  if (!options.orphans) {
    const linked = new Set(result.edges.flatMap(edge => [edge.source, edge.target]));
    result = keep(result, linked);
  }
  return result;
}

/** 한 점에서 depth 걸음 안에 있는 점만(옵시디언의 로컬 그래프). */
export function localGraph(graph: Graph, center: string, depth: number): Graph {
  if (!graph.nodes.some(node => node.id === center)) return graph;
  const ids = new Set([center]);
  let frontier = [center];
  for (let step = 0; step < depth; step++) {
    const next: string[] = [];
    for (const edge of graph.edges) {
      for (const [from, to] of [[edge.source, edge.target], [edge.target, edge.source]]) {
        if (frontier.includes(from) && !ids.has(to)) {
          ids.add(to);
          next.push(to);
        }
      }
    }
    frontier = next;
  }
  return keep(graph, ids);
}

/** 이어진 점 id → 연결 이유. */
export function neighborsOf(graph: Graph, id: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const edge of graph.edges) {
    if (edge.source === id) out.set(edge.target, edge.via);
    else if (edge.target === id) out.set(edge.source, edge.via);
  }
  return out;
}

// --- 힘 시뮬레이션 ------------------------------------------------------------

export type SimNode = { id: string; x: number; y: number; vx: number; vy: number; r: number; fx: number | null; fy: number | null; degree: number };
export type Simulation = { nodes: SimNode[]; edges: Array<{ source: SimNode; target: SimNode }>; alpha: number; alphaTarget: number };

export const ALPHA_MIN = 0.001;
const ALPHA_DECAY = 1 - Math.pow(ALPHA_MIN, 1 / 300);
const VELOCITY_DECAY = 0.4;
const INITIAL_RADIUS = 10;
const INITIAL_ANGLE = Math.PI * (3 - Math.sqrt(5));
const COLLIDE_PAD = 3;

/** 점 반지름: 연결 수의 제곱근에 비례(옵시디언처럼 많이 이어진 점이 크다). */
export function radiusOf(degree: number, nodeSize: number): number {
  return (4 + Math.sqrt(degree) * 2.6) * nodeSize;
}

/**
 * 시뮬레이션을 만든다. 이전 시뮬레이션에 있던 점은 자리를 지키고(필터를 바꿔도 그림이 흔들리지 않게),
 * 새 점은 해바라기 씨앗 모양(황금각)으로 놓는다.
 */
export function createSimulation(graph: Graph, settings: Pick<GraphSettings, "nodeSize">, previous?: Simulation): Simulation {
  const old = new Map(previous?.nodes.map(node => [node.id, node]) ?? []);
  const nodes = graph.nodes.map((node, index): SimNode => {
    const before = old.get(node.id);
    const radius = INITIAL_RADIUS * Math.sqrt(0.5 + index);
    const angle = index * INITIAL_ANGLE;
    return {
      id: node.id,
      x: before?.x ?? radius * Math.cos(angle),
      y: before?.y ?? radius * Math.sin(angle),
      vx: 0,
      vy: 0,
      r: radiusOf(node.degree, settings.nodeSize),
      fx: null,
      fy: null,
      degree: node.degree,
    };
  });
  const byId = new Map(nodes.map(node => [node.id, node]));
  const edges = graph.edges.map(edge => ({ source: byId.get(edge.source)!, target: byId.get(edge.target)! }));
  const kept = nodes.filter(node => old.has(node.id)).length;
  // 거의 그대로면 살짝만 데운다
  const alpha = previous && kept === nodes.length ? 0.3 : 1;
  return { nodes, edges, alpha, alphaTarget: 0 };
}

/** 한 걸음. 알파(남은 에너지)를 돌려준다. ALPHA_MIN보다 작고 alphaTarget이 0이면 멈춰도 된다. */
export function stepSimulation(sim: Simulation, forces: Pick<GraphSettings, "center" | "repel" | "link" | "distance">): number {
  sim.alpha += (sim.alphaTarget - sim.alpha) * ALPHA_DECAY;
  const alpha = sim.alpha;
  const { nodes, edges } = sim;

  // 선으로 당기기(d3 forceLink: 세기는 1/min(연결 수), 연결이 적은 쪽이 더 움직인다)
  for (const { source, target } of edges) {
    let dx = target.x + target.vx - source.x - source.vx || 1e-6;
    let dy = target.y + target.vy - source.y - source.vy || 1e-6;
    const length = Math.sqrt(dx * dx + dy * dy);
    const strength = forces.link / Math.max(1, Math.min(source.degree, target.degree));
    const pull = ((length - forces.distance) / length) * alpha * strength;
    dx *= pull;
    dy *= pull;
    const bias = source.degree / (source.degree + target.degree || 1);
    target.vx -= dx * bias;
    target.vy -= dy * bias;
    source.vx += dx * (1 - bias);
    source.vy += dy * (1 - bias);
  }

  // 서로 밀어내기 + 겹치지 않기(점이 수백 개 이하라 모든 쌍을 직접 센다)
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodes[j];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      if (dx === 0 && dy === 0) {
        dx = (j - i) * 1e-3;
        dy = 1e-3;
      }
      const d2 = Math.max(dx * dx + dy * dy, 1);
      const push = (forces.repel * alpha) / d2;
      a.vx -= dx * push;
      a.vy -= dy * push;
      b.vx += dx * push;
      b.vy += dy * push;
      const min = a.r + b.r + COLLIDE_PAD;
      if (d2 < min * min) {
        const d = Math.sqrt(d2);
        const overlap = ((min - d) / d) * 0.5;
        a.vx -= dx * overlap * 0.5;
        a.vy -= dy * overlap * 0.5;
        b.vx += dx * overlap * 0.5;
        b.vy += dy * overlap * 0.5;
      }
    }
  }

  // 가운데로 모으기
  for (const node of nodes) {
    node.vx -= node.x * forces.center * alpha;
    node.vy -= node.y * forces.center * alpha;
  }

  for (const node of nodes) {
    if (node.fx !== null && node.fy !== null) {
      node.x = node.fx;
      node.y = node.fy;
      node.vx = 0;
      node.vy = 0;
      continue;
    }
    node.vx *= 1 - VELOCITY_DECAY;
    node.vy *= 1 - VELOCITY_DECAY;
    node.x += node.vx;
    node.y += node.vy;
  }
  return sim.alpha;
}

/** 움직임 없이 끝까지 식힌다(동작 줄이기, 테스트). 걸음 수를 돌려준다. */
export function settleSimulation(sim: Simulation, forces: Pick<GraphSettings, "center" | "repel" | "link" | "distance">, maxSteps = 400): number {
  let steps = 0;
  while (steps < maxSteps && (sim.alpha >= ALPHA_MIN || sim.alphaTarget > 0)) {
    stepSimulation(sim, forces);
    steps++;
  }
  return steps;
}

/** 모든 점이 들어오게 하는 확대 배율과 이동(화면 가운데 맞춤). */
export function fitView(nodes: readonly SimNode[], width: number, height: number, padding = 48): { k: number; x: number; y: number } {
  if (!nodes.length) return { k: 1, x: width / 2, y: height / 2 };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const node of nodes) {
    minX = Math.min(minX, node.x - node.r);
    minY = Math.min(minY, node.y - node.r);
    maxX = Math.max(maxX, node.x + node.r);
    maxY = Math.max(maxY, node.y + node.r);
  }
  const k = Math.min(2, Math.max(0.2, Math.min((width - padding * 2) / Math.max(1, maxX - minX), (height - padding * 2) / Math.max(1, maxY - minY))));
  return { k, x: width / 2 - ((minX + maxX) / 2) * k, y: height / 2 - ((minY + maxY) / 2) * k };
}
