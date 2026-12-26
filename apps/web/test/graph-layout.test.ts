import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { RunResults } from '../src/api/types';
import { buildGraph, type Graph, type GraphLabels } from '../src/lib/graph';
import { layoutGraph, type GraphLayout } from '../src/lib/graph-layout';

const labels: GraphLabels = { others: (n) => `+${n} innych adresów`, pln: (v) => `${Math.round(v)} zł`, category: (c) => c, unvalued: 'brak wyceny' };
const all = { showExcluded: true, showCounterparties: true, showSources: true };
/** The two demo cases as the API returned them (fixtures/runs, written by `pnpm demo:results`). */
const run = (name: string) => JSON.parse(readFileSync(`../../fixtures/runs/${name}.json`, 'utf8')) as RunResults;

/** A synthetic graph with many addresses, sources and transfers: the shape of a real, busy case. */
function busy(addresses: number, perAddress: number): Graph {
  const g: Graph = { nodes: [], edges: [], roots: ['i:1', 'i:2'] };
  for (const id of g.roots) g.nodes.push({ data: { id, kind: 'identifier', label: `identifier ${id}`, ref: id } });
  for (let a = 0; a < addresses; a++) {
    const aid = `a:${a}`;
    g.nodes.push({ data: { id: aid, kind: 'address', label: `0x${a}`.padEnd(14, 'f'), sub: 'ETH 80%', ref: aid } });
    g.edges.push({ data: { id: `${a % 2}>${aid}`, source: g.roots[a % 2]!, target: aid, kind: 'linked', label: '80%' } });
    for (let s = 0; s < perAddress; s++) {
      const sid = `s:${(a * 7 + s * 3) % (addresses * 2)}`;
      if (!g.nodes.some((n) => n.data.id === sid)) g.nodes.push({ data: { id: sid, kind: 'source', label: `page-${sid}.example`, ref: sid } });
      if (!g.edges.some((e) => e.data.id === `${aid}>${sid}`)) g.edges.push({ data: { id: `${aid}>${sid}`, source: aid, target: sid, kind: 'mentioned_in' } });
    }
    if (a > 0) g.edges.push({ data: { id: `${aid}~a:${a - 1}`, source: aid, target: `a:${a - 1}`, kind: 'transfer', label: `${a * 1000} zł`, dir: 'out' } });
  }
  return g;
}

const cases: [string, Graph][] = [
  ['demo case with identifiers', buildGraph(run('identifiers'), all, labels)],
  ['demo case with an address', buildGraph(run('address'), all, labels)],
  ['demo case without sources', buildGraph(run('identifiers'), { ...all, showSources: false }, labels)],
  ['demo case without counterparties', buildGraph(run('address'), { ...all, showCounterparties: false }, labels)],
  ['30 addresses, 90 mentions, 29 transfers', busy(30, 3)],
];

const inside = (l: GraphLayout, x: number, y: number) => x >= 0 && y >= 0 && x <= l.width && y <= l.height;

describe.each(cases)('layoutGraph: %s', (_, graph) => {
  const l = layoutGraph(graph);

  it('places every node and every edge once', () => {
    expect(l.nodes.map((n) => n.node.id).sort()).toEqual(graph.nodes.map((n) => n.data.id).sort());
    expect(l.wires.map((w) => w.edge.id).sort()).toEqual(graph.edges.map((e) => e.data.id).sort());
  });

  it('no box covers another box', () => {
    const hits: string[] = [];
    for (const [i, a] of l.nodes.entries()) for (const b of l.nodes.slice(i + 1)) if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) hits.push(`${a.node.id} / ${b.node.id}`);
    expect(hits).toEqual([]);
  });

  it('wires have right angles only and none runs through a box that is not its own', () => {
    const hits: string[] = [];
    for (const w of l.wires) {
      for (let i = 1; i < w.points.length; i++) {
        const [[x0, y0], [x1, y1]] = [w.points[i - 1]!, w.points[i]!];
        expect(x0 === x1 || y0 === y1, `${w.edge.id} goes diagonally`).toBe(true);
        for (const n of l.nodes) {
          if (n.node.id === w.edge.source || n.node.id === w.edge.target) continue;
          if (Math.max(x0, x1) > n.x && Math.min(x0, x1) < n.x + n.w && Math.max(y0, y1) > n.y && Math.min(y0, y1) < n.y + n.h) hits.push(`${w.edge.id} through ${n.node.id}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it('every wire starts and ends at the side of its boxes', () => {
    const at = new Map(l.nodes.map((n) => [n.node.id, n]));
    const touches = (id: string, [x, y]: [number, number]) => {
      const n = at.get(id)!;
      return y > n.y && y < n.y + n.h && (Math.abs(x - n.x) <= 1 || Math.abs(x - n.x - n.w) <= 1);
    };
    for (const w of l.wires) {
      expect(touches(w.edge.source, w.points[0]!), `${w.edge.id}: start`).toBe(true);
      expect(touches(w.edge.target, w.points.at(-1)!), `${w.edge.id}: end`).toBe(true);
    }
  });

  it('labels stand on free paper: on no box and on no other label', () => {
    const boxes = l.wires.filter((w) => w.label).map((w) => ({ id: w.edge.id, x: w.label!.x - w.label!.w / 2, y: w.label!.y - 5, w: w.label!.w, h: 10 }));
    const hits: string[] = [];
    for (const [i, a] of boxes.entries()) {
      for (const n of l.nodes) if (a.x < n.x + n.w && n.x < a.x + a.w && a.y < n.y + n.h && n.y < a.y + a.h) hits.push(`${a.id} on ${n.node.id}`);
      for (const b of boxes.slice(i + 1)) if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) hits.push(`${a.id} on ${b.id}`);
    }
    expect(hits).toEqual([]);
  });

  it('a label stands on a horizontal part of its own wire, so it is clear what it belongs to', () => {
    for (const w of l.wires.filter((x) => x.label)) {
      const { x, y, w: width } = w.label!;
      const carried = w.points.slice(1).some(([x1, y1], i) => {
        const [x0, y0] = w.points[i]!;
        return y0 === y && y1 === y && Math.min(x0, x1) <= x - width / 2 && Math.max(x0, x1) >= x + width / 2;
      });
      expect(carried, w.edge.id).toBe(true);
    }
  });

  it('everything lies inside the canvas and the text fits its box', () => {
    for (const n of l.nodes) {
      expect(inside(l, n.x, n.y) && inside(l, n.x + n.w, n.y + n.h), n.node.id).toBe(true);
      for (const line of n.lines) expect(line.length * 7.2).toBeLessThanOrEqual(n.w - 12);
    }
    for (const w of l.wires) for (const [x, y] of w.points) expect(inside(l, x, y), w.edge.id).toBe(true);
  });

  it('is deterministic', () => {
    expect(layoutGraph(graph)).toEqual(l);
  });
});

it('both demo cases fit into the window of a 1400 px wide screen without scrolling', () => {
  for (const [, g] of cases.slice(0, 2)) expect(layoutGraph(g).width).toBeLessThanOrEqual(1214);
});

it('an empty graph is an empty drawing', () => {
  expect(layoutGraph({ nodes: [], edges: [], roots: [] })).toEqual({ width: 0, height: 0, nodes: [], wires: [] });
});
