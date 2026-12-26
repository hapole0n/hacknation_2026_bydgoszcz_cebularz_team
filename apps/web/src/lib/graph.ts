import type { AddressCategory, Band, RunResults } from '@/api/types';
import { addressKey, shortAddress } from './format';

export type NodeKind = 'identifier' | 'identity' | 'source' | 'address' | 'counterparty' | 'others';
export type EdgeKind = 'linked' | 'mentioned_in' | 'transfer' | 'published';

export interface GraphNode {
  data: {
    id: string;
    kind: NodeKind;
    label: string;
    /** Second line of the box: network and score of an address, platform of an account, type of a counterparty. */
    sub?: string;
    /** Address nodes: the attributed score (best of its links) and its band. */
    score?: number;
    band?: Band;
    excluded?: boolean;
    category?: AddressCategory | string;
    /** Details key: identifier id, evidence id, "chain:address" or identity key. */
    ref: string;
  };
}

export interface GraphEdge {
  data: { id: string; source: string; target: string; kind: EdgeKind; label?: string; band?: Band; excluded?: boolean; dir?: 'in' | 'out' | 'both' };
}

export interface GraphOptions {
  showExcluded: boolean;
  showCounterparties: boolean;
  showSources: boolean;
}

export interface GraphLabels {
  others: (count: number) => string;
  pln: (value: number) => string;
  /** Short name of an address category ("GIEŁDA"). */
  category: (category: string) => string;
  /** Money that moved but could not be valued: never drawn as 0. */
  unvalued: string;
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** Layout roots: the identifiers (or the searched address in an address case). */
  roots: string[];
}

const addrId = (chain: string, address: string) => `a:${chain}:${addressKey(address)}`;

/**
 * The graph of one run: identifiers, linked (with a score) to addresses; addresses, mentioned in sources;
 * transfers (with an amount) between addresses and counterparties. Excluded attributions are kept but flagged (alert colour, dashed).
 * Address case (no links): the searched address, the accounts that published it, their other addresses.
 */
export function buildGraph(r: RunResults, opts: GraphOptions, labels: GraphLabels): Graph {
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  const addNode = (n: GraphNode) => void (nodes.has(n.data.id) || nodes.set(n.data.id, n));
  const addEdge = (e: GraphEdge) => void (edges.has(e.data.id) || edges.set(e.data.id, e));
  const roots: string[] = [];

  const links = r.links.filter((l) => opts.showExcluded || !l.excludedReason);
  const about = (chain: string, category: string | undefined, score: number | undefined, excluded: boolean) => (excluded || score === undefined ? `${chain} ${category && category !== 'UNHOSTED' ? labels.category(category) : ''}`.trim() : `${chain} ${score}%`);
  const flowLabel = (pln: number, unvalued: number) => (pln === 0 && unvalued > 0 ? labels.unvalued : labels.pln(pln));
  const addressNodes = new Map<string, { chain: string; address: string }>();

  for (const l of links) {
    const aid = addrId(l.address.chain, l.address.address);
    const prev = nodes.get(aid);
    const excluded = !!l.excludedReason || !!prev?.data.excluded;
    if (!prev || l.score > (prev.data.score ?? -1)) {
      nodes.set(aid, { data: { id: aid, kind: 'address', label: shortAddress(l.address.address), score: l.score, band: l.band, excluded, category: l.address.category, ref: `${l.address.chain}:${l.address.address}` } });
    } else if (excluded) prev.data.excluded = true;
    if (excluded) nodes.get(aid)!.data.excluded = true;
    addressNodes.set(aid, { chain: l.address.chain, address: l.address.address });

    const iid = `i:${l.identifier.id}`;
    addNode({ data: { id: iid, kind: 'identifier', label: l.identifier.value, ref: l.identifier.id } });
    if (!roots.includes(iid)) roots.push(iid);
    addEdge({ data: { id: `${iid}>${aid}`, source: iid, target: aid, kind: 'linked', label: l.excludedReason ? '0%' : `${l.score}%`, band: l.band, excluded: !!l.excludedReason } });
  }

  if (r.links.length === 0) addIdentityGraph(r, opts, addNode, addEdge, roots, addressNodes);

  if (opts.showSources) {
    const evidence = new Map(r.evidence.map((e) => [e.id, e]));
    const pages = new Map<string, Set<string>>();
    for (const t of r.traces) {
      const aid = addrId(t.chain, t.address);
      const ev = evidence.get(t.evidenceId);
      if (!ev || !nodes.has(aid)) continue;
      addNode({ data: { id: `s:${ev.id}`, kind: 'source', label: ev.metaJson.platform, ref: ev.id } });
      pages.set(ev.metaJson.platform, (pages.get(ev.metaJson.platform) ?? new Set()).add(ev.id));
      addEdge({ data: { id: `${aid}>s:${ev.id}`, source: aid, target: `s:${ev.id}`, kind: 'mentioned_in', excluded: !!nodes.get(aid)!.data.excluded } });
    }
    // several pages of one site: the title tells them apart
    for (const ids of pages.values()) if (ids.size > 1) for (const id of ids) nodes.get(`s:${id}`)!.data.sub = evidence.get(id)!.metaJson.title ?? undefined;
  }

  if (opts.showCounterparties) {
    for (const snap of r.chain) {
      const subject = addrId(snap.address.chain, snap.address.address);
      if (!nodes.has(subject)) continue;
      const byCp = new Map<string, { address: string; name?: string; category?: string; inPln: number; outPln: number; ins: number; outs: number; unvalued: number }>();
      for (const f of snap.flows) {
        const k = addressKey(f.counterparty.address);
        const e = byCp.get(k) ?? { address: f.counterparty.address, name: f.counterparty.name, category: f.counterparty.category, inPln: 0, outPln: 0, ins: 0, outs: 0, unvalued: 0 };
        e[f.direction === 'in' ? 'inPln' : 'outPln'] += f.valuePln ?? 0;
        e[f.direction === 'in' ? 'ins' : 'outs']++;
        if (f.valuePln === null) e.unvalued++;
        byCp.set(k, e);
      }
      const unknown = { inPln: 0, outPln: 0, ins: 0, outs: 0, unvalued: 0, count: 0 };
      // the direction follows the transfers, not their value: a transfer nobody could price still has one
      const dirOf = (x: { ins: number; outs: number }) => (x.ins > 0 && x.outs > 0 ? 'both' : x.outs > 0 ? 'out' : 'in');
      for (const cp of byCp.values()) {
        const nid = addrId(snap.address.chain, cp.address);
        if (edges.has(`${nid}~${subject}`)) continue; // both ends were analysed: the transfer is already drawn from the other side
        if (nodes.has(nid) || cp.category) {
          addNode({ data: { id: nid, kind: 'counterparty', label: cp.name ?? shortAddress(cp.address), sub: cp.category ? labels.category(cp.category) : undefined, category: cp.category, ref: `${snap.address.chain}:${cp.address}` } });
          addEdge({ data: { id: `${subject}~${nid}`, source: subject, target: nid, kind: 'transfer', label: flowLabel(cp.inPln + cp.outPln, cp.unvalued), dir: dirOf(cp) } });
        } else {
          unknown.inPln += cp.inPln;
          unknown.outPln += cp.outPln;
          unknown.ins += cp.ins;
          unknown.outs += cp.outs;
          unknown.unvalued += cp.unvalued;
          unknown.count++;
        }
      }
      if (unknown.count > 0) {
        const oid = `o:${subject}`;
        addNode({ data: { id: oid, kind: 'others', label: labels.others(unknown.count), ref: subject } });
        addEdge({ data: { id: `${subject}~${oid}`, source: subject, target: oid, kind: 'transfer', label: flowLabel(unknown.inPln + unknown.outPln, unknown.unvalued), dir: dirOf(unknown) } });
      }
    }
  }

  for (const { data } of nodes.values()) if (data.kind === 'address') data.sub = about(data.ref.split(':')[0]!, data.category, data.score, !!data.excluded);
  return { nodes: [...nodes.values()], edges: [...edges.values()], roots };
}

function addIdentityGraph(
  r: RunResults,
  opts: GraphOptions,
  addNode: (n: GraphNode) => void,
  addEdge: (e: GraphEdge) => void,
  roots: string[],
  addressNodes: Map<string, { chain: string; address: string }>,
) {
  const identities = r.run.summaryJson?.identities ?? [];
  const categoryOf = new Map(r.chain.map((c) => [addrId(c.address.chain, c.address.address), c.address.category]));
  for (const id of identities) {
    const nid = `p:${id.key}`;
    addNode({ data: { id: nid, kind: 'identity', label: id.handle ?? id.name ?? id.platform, sub: id.platform, score: id.score?.score, band: (id.score?.band as Band | undefined) ?? undefined, ref: id.key } });
    for (const o of id.otherAddresses.filter((x) => opts.showExcluded || !x.excluded)) {
      const oid = addrId(o.chain, o.address);
      addNode({ data: { id: oid, kind: 'address', label: shortAddress(o.address), category: o.category, excluded: o.excluded, ref: `${o.chain}:${o.address}` } });
      addEdge({ data: { id: `${nid}>${oid}`, source: nid, target: oid, kind: 'published', excluded: o.excluded } });
    }
    if (id.targetAddress) {
      const chain = r.traces.find((t) => t.address === id.targetAddress)?.chain ?? 'ETH';
      const tid = addrId(chain, id.targetAddress);
      addNode({ data: { id: tid, kind: 'address', label: shortAddress(id.targetAddress), category: categoryOf.get(tid) ?? 'UNHOSTED', ref: `${chain}:${id.targetAddress}` } });
      addressNodes.set(tid, { chain, address: id.targetAddress });
      if (!roots.includes(tid)) roots.push(tid);
      addEdge({ data: { id: `${tid}>${nid}`, source: tid, target: nid, kind: 'published', label: id.score ? `${id.score.score}%` : undefined, band: (id.score?.band as Band | undefined) ?? undefined } });
    } else {
      // same nick elsewhere: hang it off the searched address with a dashed "possibly another person" edge
      const root = roots[0];
      if (root) addEdge({ data: { id: `${root}>${nid}`, source: root, target: nid, kind: 'published', excluded: true, label: '?' } });
    }
  }
}
