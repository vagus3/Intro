/**
 * 경험 지도: 카드 사이의 연결을 만들고, 노드를 작은 물리 법칙으로 움직인다. 순수 모듈이다(노드 테스트 대상).
 * 화면(experience-map.tsx)은 프레임마다 stepGraph를 부르고, 바뀐 좌표를 DOM에 바로 쓴다.
 *
 * 읽기 쉬운 지도를 위해 노드는 종류별 네 구역(경력·프로젝트, 활동, 기술 스택, 성격·강점)에 머물고,
 * 서로 겹치지 않으며, 마우스가 다가오면 비켜났다가 마우스가 떠나면 제자리로 돌아온다.
 */
import { sectionOf, type SectionKey } from "./vault-board.ts";
import { normalizeSkill, type BankCard } from "./vault-items.ts";

export type GraphLink = { source: string; target: string; via: string };
export type GraphNode = { ref: string; section: SectionKey; x: number; y: number; vx: number; vy: number; w: number; h: number };
export type GraphPointer = { x: number; y: number; speed: number };
export type StepOptions = {
  width: number;
  height: number;
  /** 지도 위 마우스 위치와 속력(px/ms). 지도 밖이면 null. */
  pointer: GraphPointer | null;
  /** 끌고 있는 노드. 마우스 위치에 고정된다. */
  held: string | null;
  /** 마우스가 올라간 노드. 누를 수 있게 밀어내지 않는다. */
  hovered: string | null;
};

const MAX_LINKS_PER_NODE = 6;

export const PHYSICS = {
  anchor: 0.012,
  spring: 0.004,
  linkLength: 150,
  charge: 700,
  chargeRange: 170,
  pointerRadius: 110,
  push: 0.5,
  pushPerSpeed: 1.3,
  damping: 0.82,
  maxSpeed: 26,
  gap: 8,
  pad: 10,
};

/** 구역 중심(지도 너비·높이에 대한 비율). 화면 네 귀퉁이의 구역 이름과 같은 배치다. */
const ANCHORS: Record<SectionKey, [number, number]> = {
  experience: [0.28, 0.3],
  activity: [0.72, 0.3],
  skill: [0.28, 0.74],
  trait: [0.72, 0.74],
};

export function anchorOf(section: SectionKey, width: number, height: number): { x: number; y: number } {
  const [ax, ay] = ANCHORS[section];
  return { x: ax * width, y: ay * height };
}

const WIDE = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/;

/**
 * 노드 너비: 제목이 잘리지 않을 만큼(한글·한자·가나는 글자당 12px, 나머지는 7px, 좌우 여백 26px), 64~140px.
 * 화면은 이 너비로 노드를 그리므로, 겹침 계산과 실제 크기가 같다.
 */
export function nodeWidth(title: string): number {
  let width = 26;
  for (const char of title.trim()) width += WIDE.test(char) ? 12 : 7;
  return Math.round(Math.min(140, Math.max(64, width)));
}

function cardWords(card: BankCard): string {
  return normalizeSkill([card.title, card.subtitle, card.text, card.tags.join(" ")].join(" "));
}

function foldTag(tag: string): string {
  return tag.normalize("NFKC").toLowerCase().trim();
}

/**
 * 연결: (1) 기술 스택 이름이 다른 카드 글에 나오면(3자 미만 이름은 같은 태그일 때만),
 * (2) 두 카드에 같은 태그가 있으면. 한 노드에 6개까지만 이어 지도가 엉키지 않게 한다.
 */
export function graphLinks(cards: BankCard[]): GraphLink[] {
  const links: GraphLink[] = [];
  const seen = new Set<string>();
  const degree = new Map<string, number>();
  const add = (a: BankCard, b: BankCard, via: string) => {
    if (a.ref === b.ref) return;
    const key = a.ref < b.ref ? `${a.ref}|${b.ref}` : `${b.ref}|${a.ref}`;
    if (seen.has(key)) return;
    if ((degree.get(a.ref) ?? 0) >= MAX_LINKS_PER_NODE || (degree.get(b.ref) ?? 0) >= MAX_LINKS_PER_NODE) return;
    seen.add(key);
    degree.set(a.ref, (degree.get(a.ref) ?? 0) + 1);
    degree.set(b.ref, (degree.get(b.ref) ?? 0) + 1);
    links.push({ source: a.ref, target: b.ref, via });
  };

  const others = cards.filter(card => card.kind !== "skill");
  for (const skill of cards.filter(card => card.kind === "skill")) {
    const key = normalizeSkill(skill.title);
    if (!key) continue;
    for (const other of others) {
      const mentioned = key.length >= 3 ? cardWords(other).includes(key) : other.tags.some(tag => normalizeSkill(tag) === key);
      if (mentioned) add(skill, other, skill.title);
    }
  }

  const byTag = new Map<string, { label: string; cards: BankCard[] }>();
  for (const card of cards) {
    for (const tag of card.tags) {
      const key = foldTag(tag);
      if (!key) continue;
      const entry = byTag.get(key) ?? { label: tag.trim(), cards: [] };
      if (!entry.cards.includes(card)) entry.cards.push(card);
      byTag.set(key, entry);
    }
  }
  for (const { label, cards: members } of byTag.values()) {
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) add(members[i], members[j], `#${label}`);
    }
  }
  return links;
}

/** 이어진 카드 ref → 연결 이유 목록. 미리 보기의 '연결된 경험'에 쓴다. */
export function neighbors(links: GraphLink[], ref: string): Array<{ ref: string; via: string }> {
  return links
    .filter(link => link.source === ref || link.target === ref)
    .map(link => ({ ref: link.source === ref ? link.target : link.source, via: link.via }));
}

/**
 * 노드를 놓는다. 이미 있던 노드는 자리를 지키고, 새 노드는 자기 구역 중심 둘레에 해바라기 씨앗 모양(황금각)으로 놓는다.
 * 난수를 쓰지 않아 같은 입력이면 늘 같은 자리다.
 */
export function seedNodes(
  cards: BankCard[],
  width: number,
  height: number,
  previous: ReadonlyMap<string, GraphNode> = new Map(),
): GraphNode[] {
  const counts = new Map<SectionKey, number>();
  return cards.map(card => {
    const section = sectionOf(card);
    const index = counts.get(section) ?? 0;
    counts.set(section, index + 1);
    const old = previous.get(card.ref);
    if (old) return { ...old, section, w: nodeWidth(card.title) };
    const anchor = anchorOf(section, width, height);
    const angle = index * 2.39996;
    const radius = 26 * Math.sqrt(index + 0.5);
    return {
      ref: card.ref,
      section,
      x: anchor.x + Math.cos(angle) * radius * 1.6,
      y: anchor.y + Math.sin(angle) * radius,
      vx: 0,
      vy: 0,
      w: nodeWidth(card.title),
      h: 34,
    };
  });
}

function clamp(value: number, low: number, high: number): number {
  return low > high ? (low + high) / 2 : Math.min(high, Math.max(low, value));
}

/**
 * 한 프레임 움직인다. 노드 좌표(가운데 기준)와 속도를 그 자리에서 바꾸고, 운동 에너지 합을 돌려준다.
 *
 * 힘으로 속도를 바꿔 움직인 뒤 겹침과 지도 경계는 좌표로 바로 고친다. 그다음 속도를 '이번 프레임에 실제로 움직인 거리'로
 * 다시 정한다(위치 기반 동역학). 그러지 않으면 구역 중심으로 당기는 힘에 밀려 서로 맞붙은 노드가, 겹침 풀기로 제자리에 묶여
 * 있는데도 속도만 계속 남아 지도가 멈추지 않는다.
 */
export function stepGraph(nodes: GraphNode[], links: GraphLink[], options: StepOptions): number {
  const { width, height, pointer, held, hovered } = options;
  const p = PHYSICS;
  const at = new Map(nodes.map(node => [node.ref, node]));
  const startX = nodes.map(node => node.x);
  const startY = nodes.map(node => node.y);

  for (const node of nodes) {
    const anchor = anchorOf(node.section, width, height);
    node.vx += (anchor.x - node.x) * p.anchor;
    node.vy += (anchor.y - node.y) * p.anchor;
  }

  for (const link of links) {
    const a = at.get(link.source);
    const b = at.get(link.target);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const distance = Math.max(1, Math.hypot(dx, dy));
    const force = ((distance - p.linkLength) / distance) * p.spring;
    a.vx += dx * force;
    a.vy += dy * force;
    b.vx -= dx * force;
    b.vy -= dy * force;
  }

  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      if (dx === 0 && dy === 0) {
        dx = (j - i) % 2 ? 0.5 : -0.5;
        dy = 0.25;
      }
      const d2 = dx * dx + dy * dy;
      if (d2 > p.chargeRange * p.chargeRange) continue;
      const distance = Math.sqrt(d2);
      const force = p.charge / Math.max(d2, 400);
      a.vx -= (dx / distance) * force;
      a.vy -= (dy / distance) * force;
      b.vx += (dx / distance) * force;
      b.vy += (dy / distance) * force;
    }
  }

  if (pointer) {
    for (const node of nodes) {
      if (node.ref === hovered || node.ref === held) continue;
      const nearX = clamp(pointer.x, node.x - node.w / 2, node.x + node.w / 2);
      const nearY = clamp(pointer.y, node.y - node.h / 2, node.y + node.h / 2);
      const gap = Math.hypot(nearX - pointer.x, nearY - pointer.y);
      if (gap >= p.pointerRadius) continue;
      let dx = node.x - pointer.x;
      let dy = node.y - pointer.y;
      const length = Math.hypot(dx, dy) || 1;
      dx /= length;
      dy /= length;
      const closeness = 1 - gap / p.pointerRadius;
      const strength = closeness * closeness * (p.push + p.pushPerSpeed * Math.min(pointer.speed, 3));
      node.vx += dx * strength;
      node.vy += dy * strength;
    }
  }

  for (const node of nodes) {
    if (node.ref === held) {
      node.vx = 0;
      node.vy = 0;
      continue;
    }
    node.vx *= p.damping;
    node.vy *= p.damping;
    const speed = Math.hypot(node.vx, node.vy);
    if (speed > p.maxSpeed) {
      node.vx = (node.vx / speed) * p.maxSpeed;
      node.vy = (node.vy / speed) * p.maxSpeed;
    }
    node.x += node.vx;
    node.y += node.vy;
  }

  // 겹침 풀기: 덜 겹친 축으로 반씩 민다. 끌고 있는 노드는 움직이지 않는다.
  const passes = nodes.length > 24 ? 6 : 2;
  for (let pass = 0; pass < passes; pass++) {
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const overlapX = (a.w + b.w) / 2 + p.gap - Math.abs(dx);
        const overlapY = (a.h + b.h) / 2 + p.gap - Math.abs(dy);
        if (overlapX <= 0 || overlapY <= 0) continue;
        const shareA = a.ref === held ? 0 : b.ref === held ? 1 : 0.5;
        const shareB = 1 - shareA;
        if (overlapX < overlapY) {
          const sign = dx === 0 ? (i % 2 ? 1 : -1) : Math.sign(dx);
          a.x -= sign * overlapX * shareA;
          b.x += sign * overlapX * shareB;
        } else {
          const sign = dy === 0 ? (i % 2 ? 1 : -1) : Math.sign(dy);
          a.y -= sign * overlapY * shareA;
          b.y += sign * overlapY * shareB;
        }
      }
    }
  }

  let energy = 0;
  nodes.forEach((node, index) => {
    node.x = clamp(node.x, node.w / 2 + p.pad, width - node.w / 2 - p.pad);
    node.y = clamp(node.y, node.h / 2 + p.pad, height - node.h / 2 - p.pad);
    if (node.ref === held) return;
    // 겹침 풀기와 경계에 막힌 만큼은 속도에서도 빠진다. 크게 떼어 낸 한 번이 튕겨 나가지 않게 최고 속도로 자른다.
    const vx = node.x - startX[index];
    const vy = node.y - startY[index];
    const speed = Math.hypot(vx, vy);
    const scale = speed > p.maxSpeed ? p.maxSpeed / speed : 1;
    node.vx = vx * scale;
    node.vy = vy * scale;
    energy += node.vx * node.vx + node.vy * node.vy;
  });
  return energy;
}

/** 지도 높이: 노드가 많을수록 키운다(440~780px). */
export function mapHeight(count: number): number {
  return Math.round(Math.min(780, Math.max(440, 320 + count * 14)));
}

/**
 * 이 너비에서 쓸 지도 높이. 좁은 화면(휴대폰)에 노드가 많으면 mapHeight보다 키워(최대 1400px) 노드가 덜 겹치게 한다.
 * 노드 하나가 차지하는 넓이(너비+16 × 50px)의 합에 여유 1.8배를 두고 너비로 나눈다.
 */
export function mapHeightFor(cards: BankCard[], width: number): number {
  const area = cards.reduce((sum, card) => sum + (nodeWidth(card.title) + 16) * 50, 0) * 1.8;
  return Math.round(Math.min(1400, Math.max(mapHeight(cards.length), area / Math.max(width, 1))));
}
