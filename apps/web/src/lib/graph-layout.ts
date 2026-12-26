import type { Graph, GraphEdge, GraphNode } from './graph';

/**
 * A layered drawing of the link graph: identifiers, then addresses, then what is known about each address (its sources and counterparties),
 * wires with right angles only. Pure and deterministic: the same run always gives the same picture. Three promises, each checked by a test on the demo case:
 * no box covers another box, no wire runs through a box it does not belong to, everything lies inside the canvas.
 */

export interface PlacedNode {
  node: GraphNode['data'];
  x: number;
  y: number;
  w: number;
  h: number;
  /** One or two lines of text, already cut to the width of the box. */
  lines: string[];
}
export interface Wire {
  edge: GraphEdge['data'];
  points: [number, number][];
  /** Where the label stands (its middle). */
  label?: { x: number; y: number; w: number; text: string };
}
export interface GraphLayout {
  width: number;
  height: number;
  nodes: PlacedNode[];
  wires: Wire[];
}

/** IBM Plex Mono is 0.6 em wide, so the width of a text is known without a browser. */
export const FONT_PX = 12;
const CHAR = FONT_PX * 0.6;
export const LABEL_PX = 11;
const LABEL_CHAR = LABEL_PX * 0.6;
const LINE = 15;
const PAD_X = 9;
const PAD_Y = 5;
const MARGIN = 14;
const LANE = 9;
const MAX_CHARS = 28;
/** Free height between two boxes of one column, and the height kept free for a wire that crosses a column. */
const GAP_Y = 9;
const PASS = 12;
/** Above this number of wires in one gap the order of the lanes is not improved any more: it would take too long and help too little. */
const MAX_TRUNKS = 40;

const cut = (s: string) => (s.length > MAX_CHARS ? `${s.slice(0, MAX_CHARS - 1)}…` : s);
/** One place in a column: a node, or the passage of a wire that goes on to a later column. */
interface Slot {
  key: string;
  node?: GraphNode['data'];
  w: number;
  h: number;
  y: number;
  lines: string[];
}
/** The part of an edge between two neighbouring columns (or, `bracket`, between two boxes of one column). */
interface Hop {
  edge: GraphEdge['data'];
  from: Slot;
  to: Slot;
  column: number;
  bracket: boolean;
  last: boolean;
  /** Distance of the wire from the middle of the box, so that several wires can end side by side. */
  outAt: number;
  inAt: number;
  lane: number;
}

function columnsOf(g: Graph): Map<string, number> {
  const column = new Map<string, number>(g.roots.map((id) => [id, 0]));
  const queue = [...g.roots];
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    for (const e of g.edges) {
      if (e.data.source !== id || (e.data.kind !== 'linked' && e.data.kind !== 'published') || column.has(e.data.target)) continue;
      column.set(e.data.target, column.get(id)! + 1);
      queue.push(e.data.target);
    }
  }
  const last = Math.max(0, ...column.values());
  for (const { data } of g.nodes) if (!column.has(data.id)) column.set(data.id, data.kind === 'address' ? last : last + 1);
  return column;
}

/** Moves the boxes of one column towards the boxes they are connected with, without changing their order or letting them touch. */
function settle(slots: Slot[], wanted: (s: Slot) => number | undefined) {
  const want = slots.map((s) => wanted(s) ?? s.y);
  // groups of touching boxes move together to the mean of what they want (pool adjacent violators)
  const groups: { top: number; height: number; shift: number; n: number; first: number; count: number }[] = [];
  slots.forEach((s, i) => {
    groups.push({ top: want[i]! - s.h / 2, height: s.h + GAP_Y, shift: want[i]! - s.h / 2, n: 1, first: i, count: 1 });
    while (groups.length > 1 && groups.at(-2)!.top + groups.at(-2)!.height > groups.at(-1)!.top) {
      const b = groups.pop()!;
      const a = groups.at(-1)!;
      a.shift = (a.shift * a.n + (b.shift - a.height) * b.n) / (a.n + b.n);
      a.n += b.n;
      a.top = a.shift;
      a.height += b.height;
      a.count += b.count;
    }
  });
  for (const g of groups) {
    let y = g.top;
    for (let i = g.first; i < g.first + g.count; i++) {
      slots[i]!.y = y + slots[i]!.h / 2;
      y += slots[i]!.h + GAP_Y;
    }
  }
}

/** Several wires at one side of a box: spread over its height, in the order given. */
const spread = (i: number, n: number, height: number) => (n === 1 ? 0 : (i - (n - 1) / 2) * Math.min(12, (height - 10) / (n - 1)));

export function layoutGraph(g: Graph): GraphLayout {
  if (g.nodes.length === 0) return { width: 0, height: 0, nodes: [], wires: [] };
  const columnOf = columnsOf(g);
  const columns: Slot[][] = Array.from({ length: Math.max(...columnOf.values()) + 1 }, () => []);
  const slotOf = new Map<string, Slot>();
  for (const { data } of g.nodes) {
    const lines = [cut(data.label), ...(data.sub ? [cut(data.sub)] : [])];
    const slot: Slot = { key: data.id, node: data, w: Math.ceil(Math.max(...lines.map((l) => l.length)) * CHAR) + 2 * PAD_X, h: lines.length * LINE + 2 * PAD_Y, y: 0, lines };
    slotOf.set(data.id, slot);
    columns[columnOf.get(data.id)!]!.push(slot);
  }

  // Cut every edge into hops between neighbouring columns; a wire that passes a column gets a free passage there. Wires from one address to
  // its sources share the passage, a transfer has its own (it carries an amount and a direction).
  const passages = new Map<string, Slot>();
  const hops: Hop[] = [];
  const hop = (edge: GraphEdge['data'], from: Slot, to: Slot, column: number, last: boolean, bracket = false) => hops.push({ edge, from, to, column, last, bracket, outAt: 0, inAt: 0, lane: 0 });
  for (const { data } of g.edges) {
    const [a, b] = [columnOf.get(data.source)!, columnOf.get(data.target)!];
    if (a === b) {
      hop(data, slotOf.get(data.source)!, slotOf.get(data.target)!, a, true, true);
      continue;
    }
    const back = a > b; // only an address of an earlier column as a counterparty: drawn from left to right all the same
    let prev = slotOf.get(back ? data.target : data.source)!;
    for (let c = Math.min(a, b) + 1; c < Math.max(a, b); c++) {
      const key = `${data.kind === 'mentioned_in' ? `${data.source}${data.excluded ? '!' : ''}` : data.id}#${c}`;
      let pass = passages.get(key);
      if (!pass) {
        pass = { key, w: 0, h: PASS - GAP_Y, y: 0, lines: [] };
        passages.set(key, pass);
        columns[c]!.push(pass);
      }
      hop(data, prev, pass, c - 1, false);
      prev = pass;
    }
    hop(data, prev, slotOf.get(back ? data.source : data.target)!, Math.max(a, b) - 1, true);
  }

  // Order: the first columns keep the order of the run (best score first), sources and counterparties follow the addresses they belong to.
  const stack = (slots: Slot[]) => {
    let y = 0;
    for (const s of slots) {
      s.y = y + s.h / 2;
      y += s.h + GAP_Y;
    }
  };
  columns.forEach(stack);
  const mean = (xs: number[]) => (xs.length === 0 ? undefined : xs.reduce((s, x) => s + x, 0) / xs.length);
  const left = (s: Slot) => mean(hops.filter((h) => h.to === s && !h.bracket).map((h) => h.from.y));
  const right = (s: Slot) => mean(hops.filter((h) => h.from === s && !h.bracket).map((h) => h.to.y));
  const firstFree = Math.max(0, ...g.nodes.filter((n) => !['source', 'counterparty', 'others'].includes(n.data.kind)).map((n) => columnOf.get(n.data.id)!)) + 1;
  for (let c = firstFree; c < columns.length; c++) {
    const at = new Map(columns[c]!.map((s, i) => [s, [left(s) ?? 0, i] as const]));
    columns[c]!.sort((a, b) => at.get(a)![0] - at.get(b)![0] || at.get(a)![1] - at.get(b)![1]);
    stack(columns[c]!);
  }
  for (let round = 0; round < 6; round++) {
    for (let c = 1; c < columns.length; c++) settle(columns[c]!, left);
    for (let c = columns.length - 2; c >= 0; c--) settle(columns[c]!, (s) => mean([right(s), c > 0 ? left(s) : undefined].filter((v): v is number => v !== undefined)));
  }

  // Wires that share a side of a box end next to each other, ordered by where they come from.
  const sides = <K extends 'from' | 'to'>(side: K, set: (h: Hop, at: number) => void) => {
    const by = new Map<Slot, Hop[]>();
    for (const h of hops) {
      const s = h[side];
      // a bracket leaves and enters on the right side of its boxes: both ends count with the outgoing wires
      if (h.bracket && side === 'to') continue;
      by.set(s, [...(by.get(s) ?? []), h]);
      if (h.bracket) by.set(h.to, [...(by.get(h.to) ?? []), h]);
    }
    for (const [s, list] of by) {
      const other = (h: Hop) => (h.bracket ? (h.from === s ? h.to.y : h.from.y) : h[side === 'from' ? 'to' : 'from'].y);
      // wires of one kind to many boxes may share the start (excluded ones apart from the others); every transfer gets its own
      const groupOf = (h: Hop) => (side === 'to' || h.edge.kind === 'transfer' ? h.edge.id : `${h.edge.kind}${h.edge.excluded ? '!' : ''}`);
      const groups = [...new Set(list.map(groupOf))];
      groups.sort((a, b) => mean(list.filter((h) => groupOf(h) === a).map(other))! - mean(list.filter((h) => groupOf(h) === b).map(other))!);
      for (const h of list) {
        const at = s.node ? spread(groups.indexOf(groupOf(h)), groups.length, s.h) : 0;
        if (h.bracket && h.to === s) h.inAt = at;
        else set(h, at);
      }
    }
  };
  sides('from', (h, at) => (h.outAt = at));
  sides('to', (h, at) => (h.inAt = at));

  // Lanes: vertical parts in one gap may share a lane only when they do not meet; wires of one box to boxes of one kind share a trunk.
  const lanes = columns.map(() => 0);
  const trunks = new Map<string, Hop[]>();
  for (const h of hops) {
    const k = h.bracket ? h.edge.id : `${h.from.key}|${h.outAt}`;
    trunks.set(`${h.column}|${k}`, [...(trunks.get(`${h.column}|${k}`) ?? []), h]);
  }
  const taken = columns.map(() => [] as [number, number][][]);
  const ys = (list: Hop[]) => list.flatMap((h) => [h.from.y + h.outAt, h.to.y + h.inAt]);
  for (const list of [...trunks.values()].sort((a, b) => Math.max(...ys(b)) - Math.min(...ys(b)) - (Math.max(...ys(a)) - Math.min(...ys(a))))) {
    const span: [number, number] = [Math.min(...ys(list)) - 4, Math.max(...ys(list)) + 4];
    const rows = taken[list[0]!.column]!;
    let lane = rows.findIndex((r) => r.every(([a, b]) => b < span[0] || a > span[1]));
    if (lane < 0) lane = rows.push([]) - 1;
    rows[lane]!.push(span);
    for (const h of list) h.lane = lane;
    lanes[list[0]!.column] = rows.length;
  }

  // Order of the lanes: as few crossings as possible, and no two wires side by side at almost the same height, where they could be mixed up.
  const starts = (list: Hop[]) => [...new Set(list.flatMap((h) => (h.bracket ? [h.from.y + h.outAt, h.to.y + h.inAt] : [h.from.y + h.outAt])))];
  const ends = (list: Hop[]) => (list[0]!.bracket ? [] : list.map((h) => h.to.y + h.inAt));
  for (let c = 0; c < columns.length; c++) {
    const here = [...trunks.values()].filter((l) => l[0]!.column === c).map((list) => ({ list, starts: starts(list), ends: ends(list), top: Math.min(...ys(list)), bottom: Math.max(...ys(list)) }));
    if (here.length > MAX_TRUNKS) continue;
    const cost = () => {
      let sum = 0;
      for (const a of here) {
        for (const b of here) {
          const [la, lb] = [a.list[0]!.lane, b.list[0]!.lane];
          if (la === lb) continue;
          sum += (la < lb ? b.starts : b.ends).filter((y) => y > a.top - 1 && y < a.bottom + 1).length;
          if (la < lb) sum += 5 * a.ends.filter((y) => b.starts.some((s) => Math.abs(s - y) < 7)).length;
        }
      }
      return sum;
    };
    const swap = (a: number, b: number) => {
      for (const h of here.flatMap((t) => t.list)) h.lane = h.lane === a ? b : h.lane === b ? a : h.lane;
    };
    let best = cost();
    for (let better = true; better; ) {
      better = false;
      for (let a = 0; a < lanes[c]!; a++) {
        for (let b = a + 1; b < lanes[c]!; b++) {
          swap(a, b);
          const now = cost();
          if (now < best) [best, better] = [now, true];
          else swap(a, b);
        }
      }
    }
  }

  // Horizontal positions: a gap is as wide as its lanes and the longest label that has to stand in it.
  const labelWidth = (text: string) => Math.ceil(text.length * LABEL_CHAR) + 6;
  // a transfer inside a column has its label beside its target, so the lanes of that gap start behind the label
  const laneStart = (c: number) => 12 + Math.max(0, ...hops.filter((h) => h.bracket && h.column === c && h.edge.label).map((h) => labelWidth(h.edge.label!) + 8));
  const x: number[] = [MARGIN];
  const widthOf = (c: number) => Math.max(0, ...columns[c]!.map((s) => s.w));
  const laneRoom = (c: number) => laneStart(c) + lanes[c]! * LANE;
  for (let c = 0; c + 1 < columns.length; c++) {
    const labels = hops.filter((h) => h.column === c && h.last && !h.bracket && h.edge.label).map((h) => labelWidth(h.edge.label!));
    x.push(x[c]! + widthOf(c) + laneRoom(c) + Math.max(14, ...labels.map((w) => w + 16)));
  }

  const lastColumn = columns.length - 1;
  const bracketRoom = lanes[lastColumn] ? laneRoom(lastColumn) : 0;
  const top = Math.min(...columns.flat().map((s) => s.y - s.h / 2));
  const dy = MARGIN - top;
  const xOf = new Map<Slot, number>(columns.flatMap((slots, c) => slots.map((s) => [s, x[c]!] as const)));
  const leftEdge = (s: Slot) => xOf.get(s)!;
  const rightEdge = (s: Slot, c: number) => xOf.get(s)! + (s.node ? s.w : widthOf(c));
  const px = (v: number) => Math.round(v) + 0.5;

  const byEdge = new Map<string, Hop[]>();
  for (const h of hops) byEdge.set(h.edge.id, [...(byEdge.get(h.edge.id) ?? []), h]);
  const wires = [...byEdge.values()].map((list): Wire => {
    const points: [number, number][] = [];
    let label: Wire['label'];
    for (const h of list) {
      const y0 = px(h.from.y + h.outAt + dy);
      const y1 = px(h.to.y + h.inAt + dy);
      const lx = px(x[h.column]! + widthOf(h.column) + laneStart(h.column) + h.lane * LANE);
      const x0 = px(rightEdge(h.from, h.column));
      const x1 = h.bracket ? px(rightEdge(h.to, h.column)) : px(leftEdge(h.to));
      points.push([x0, y0], [lx, y0], [lx, y1], [x1, y1]);
      if (h.last && h.edge.label) {
        const w = labelWidth(h.edge.label);
        label = { x: h.bracket ? x1 + 12 + w / 2 : x1 - 12 - w / 2, y: y1, w, text: h.edge.label };
      }
    }
    // drop points that repeat or lie on a straight line
    const clean = points.filter((p, i) => i === 0 || p[0] !== points[i - 1]![0] || p[1] !== points[i - 1]![1]).filter((p, i, a) => i === 0 || i === a.length - 1 || !((a[i - 1]![0] === p[0] && a[i + 1]![0] === p[0]) || (a[i - 1]![1] === p[1] && a[i + 1]![1] === p[1])));
    return { edge: list[0]!.edge, points: columnOf.get(list[0]!.edge.source)! > columnOf.get(list[0]!.edge.target)! ? clean.reverse() : clean, label };
  });

  return {
    width: Math.ceil(x[lastColumn]! + widthOf(lastColumn) + bracketRoom + MARGIN),
    height: Math.ceil(Math.max(...columns.flat().map((s) => s.y + s.h / 2)) + dy + MARGIN),
    nodes: columns.flat().filter((s) => s.node).map((s) => ({ node: s.node!, x: xOf.get(s)!, y: Math.round(s.y - s.h / 2 + dy), w: s.w, h: s.h, lines: s.lines })),
    wires,
  };
}
