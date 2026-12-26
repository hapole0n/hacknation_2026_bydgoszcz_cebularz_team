import { describe, expect, it } from 'vitest';
import type { LinkDto, RunResults } from '../src/api/types';
import { buildGraph, type GraphLabels } from '../src/lib/graph';

const labels: GraphLabels = { others: (n) => `+${n} others`, pln: (v) => `${v} PLN`, category: (c) => c.toLowerCase(), unvalued: 'not valued' };
const all = { showExcluded: true, showCounterparties: true, showSources: true };
const A = '0x1111111111111111111111111111111111111111';
const B = '0x2222222222222222222222222222222222222222';
const K = 'TKantorKantorKantorKantorKantorKant1';

const link = (id: string, identifier: string, type: 'NICK' | 'EMAIL', address: string, score: number, extra: Partial<LinkDto> = {}): LinkDto =>
  ({
    id,
    runId: 'r',
    identifierId: identifier,
    score,
    band: score >= 80 ? 'VERY_HIGH' : score === 0 ? 'EXCLUDED' : 'LOW',
    breakdownJson: [],
    hintsJson: [],
    excludedReason: null,
    analystDecision: null,
    analystNote: null,
    analystName: null,
    decidedAt: null,
    identifier: { id: identifier, type, value: identifier },
    address: { chain: 'ETH', address, category: 'UNHOSTED', labels: [], isContract: null },
    ...extra,
  }) as LinkDto;

let n = 0;
const flow = (direction: 'in' | 'out', address: string, valuePln: number | null, category?: string, name?: string) => ({
  time: '2026-10-01T00:00:00Z',
  tx: `t${n++}`,
  direction,
  counterparty: { address, category, name },
  asset: 'USDT',
  amount: 1,
  valuePln,
  valueEur: null,
  tags: [],
});

const base = (): RunResults =>
  ({
    run: { id: 'r', caseId: 'c', status: 'DONE', startedAt: '', finishedAt: '', rulesVersion: '1.2.0', appVersion: '0', paramsJson: { connectors: ['sandbox'], asOf: '', chain: 'fixture' }, summaryJson: null },
    links: [
      link('l1', 'jtestowy', 'NICK', A, 100),
      link('l2', 'jtestowy', 'NICK', B, 0, { excludedReason: 'EXCL_CEX', address: { chain: 'ETH', address: B, category: 'CEX_CUSTODIAL', labels: [], isContract: false } }),
      link('l3', 'jan@example.org', 'EMAIL', A, 95),
    ],
    evidence: [
      { id: 'e1', connectorId: 'sandbox', url: 'http://x/1', resourceId: null, fetchedAt: '', sha256: 'a'.repeat(64), snippet: 's', archiveUrl: null, sourceType: 'OFFICIAL_PROFILE', metaJson: { platform: 'site.example', origin: 'OWN_PROFILE', author: null, publishedAt: null, title: null, snapshotOf: null, round: 1 } },
    ],
    traces: [
      { id: 't1', evidenceId: 'e1', chain: 'ETH', address: A, contextType: 'DONATION', contextSnippet: '', position: 0 },
      { id: 't2', evidenceId: 'e1', chain: 'ETH', address: B, contextType: 'DISCUSSION', contextSnippet: '', position: 1 },
    ],
    chain: [
      {
        address: { chain: 'ETH', address: A, category: 'UNHOSTED' },
        provider: 'fixture',
        fetchedAt: '',
        indicators: {},
        flows: [
          flow('out', B, 100, 'CEX_CUSTODIAL', 'Binance'),
          flow('out', K, 50, 'CASP_KANTOR', 'Kantor'),
          flow('in', '0xaaa0000000000000000000000000000000000001', 10),
          flow('in', '0xaaa0000000000000000000000000000000000002', 20),
          flow('out', '0xaaa0000000000000000000000000000000000001', 5),
        ],
      },
    ],
  }) as unknown as RunResults;

describe('buildGraph', () => {
  it('draws identifiers, addresses, sources and counterparties with the right edges', () => {
    const g = buildGraph(base(), all, labels);
    const kinds = (k: string) => g.nodes.filter((x) => x.data.kind === k).map((x) => x.data.id);
    expect(kinds('identifier')).toHaveLength(2);
    expect(kinds('address')).toHaveLength(2);
    expect(kinds('source')).toEqual(['s:e1']);
    expect([...g.roots].sort()).toEqual(['i:jan@example.org', 'i:jtestowy']);
    const linked = g.edges.filter((e) => e.data.kind === 'linked');
    expect(linked.map((e) => [e.data.label, !!e.data.excluded]).sort()).toEqual([['0%', true], ['100%', false], ['95%', false]]);
  });

  it('flags excluded addresses and keeps the best score of an address', () => {
    const g = buildGraph(base(), all, labels);
    const a = g.nodes.find((x) => x.data.id === `a:ETH:${A}`)!;
    const b = g.nodes.find((x) => x.data.id === `a:ETH:${B}`)!;
    expect(a.data).toMatchObject({ score: 100, band: 'VERY_HIGH', excluded: false });
    expect(b.data).toMatchObject({ excluded: true, category: 'CEX_CUSTODIAL' });
    expect(g.edges.find((e) => e.data.target === b.data.id && e.data.kind === 'linked')?.data.excluded).toBe(true);
  });

  it('reuses an address node as a counterparty, adds recognised counterparties, and folds the rest into one node', () => {
    const g = buildGraph(base(), all, labels);
    const transfers = g.edges.filter((e) => e.data.kind === 'transfer');
    expect(transfers.map((e) => e.data.target).sort()).toEqual([`a:ETH:${B}`, `a:ETH:${K}`, `o:a:ETH:${A}`].sort());
    expect(g.nodes.find((x) => x.data.id === `a:ETH:${K}`)?.data).toMatchObject({ kind: 'counterparty', label: 'Kantor', category: 'CASP_KANTOR' });
    const others = g.nodes.find((x) => x.data.kind === 'others')!;
    expect(others.data.label).toBe('+2 others');
    expect(transfers.find((e) => e.data.target === others.data.id)?.data).toMatchObject({ label: '35 PLN', dir: 'both' });
    expect(transfers.find((e) => e.data.target === `a:ETH:${B}`)?.data).toMatchObject({ dir: 'out', label: '100 PLN' });
  });

  it('the second line of a box says what it is: network and score, or network and category when excluded', () => {
    const g = buildGraph(base(), all, labels);
    const sub = (id: string) => g.nodes.find((x) => x.data.id === id)?.data.sub;
    expect(sub(`a:ETH:${A}`)).toBe('ETH 100%');
    expect(sub(`a:ETH:${B}`)).toBe('ETH cex_custodial');
    expect(sub(`a:ETH:${K}`)).toBe('casp_kantor');
    expect(sub('s:e1')).toBeUndefined(); // the only page of its site
  });

  it('two pages of one site carry their titles, so they can be told apart', () => {
    const r = base();
    r.evidence.push({ ...r.evidence[0]!, id: 'e2', metaJson: { ...r.evidence[0]!.metaJson, title: 'Archive 2021' } });
    r.evidence[0]!.metaJson.title = 'Home page';
    r.traces.push({ ...r.traces[0]!, id: 't3', evidenceId: 'e2' });
    const g = buildGraph(r, all, labels);
    expect(g.nodes.filter((x) => x.data.kind === 'source').map((x) => [x.data.label, x.data.sub])).toEqual([['site.example', 'Home page'], ['site.example', 'Archive 2021']]);
  });

  it('a transfer without a price keeps its direction and is never drawn as zero', () => {
    const r = base();
    r.chain[0]!.flows = [flow('out', K, null, 'CASP_KANTOR', 'Kantor'), flow('in', B, 100, 'CEX_CUSTODIAL')] as never;
    const g = buildGraph(r, all, labels);
    expect(g.edges.find((e) => e.data.target === `a:ETH:${K}`)?.data).toMatchObject({ dir: 'out', label: 'not valued' });
    expect(g.edges.find((e) => e.data.target === `a:ETH:${B}` && e.data.kind === 'transfer')?.data).toMatchObject({ dir: 'in', label: '100 PLN' });
  });

  it('a transfer between two analysed addresses is drawn once', () => {
    const r = base();
    r.chain.push({ ...r.chain[0]!, address: { chain: 'ETH', address: B, category: 'CEX_CUSTODIAL' }, flows: [flow('in', A, 100)] } as never);
    const between = buildGraph(r, all, labels).edges.filter((e) => e.data.kind === 'transfer' && [e.data.source, e.data.target].includes(`a:ETH:${A}`) && [e.data.source, e.data.target].includes(`a:ETH:${B}`));
    expect(between).toHaveLength(1);
  });

  it('filters: excluded addresses, sources and counterparties can be hidden', () => {
    const noExcluded = buildGraph(base(), { ...all, showExcluded: false }, labels);
    expect(noExcluded.edges.some((e) => e.data.kind === 'linked' && e.data.excluded)).toBe(false);
    expect(noExcluded.nodes.some((x) => x.data.kind === 'address' && x.data.excluded)).toBe(false);
    const bare = buildGraph(base(), { showExcluded: true, showCounterparties: false, showSources: false }, labels);
    expect(bare.nodes.map((x) => x.data.kind).sort()).toEqual(['address', 'address', 'identifier', 'identifier']);
    expect(bare.edges.every((e) => e.data.kind === 'linked')).toBe(true);
  });

  it('address case: the searched address, the accounts that published it, their other addresses', () => {
    const r = base();
    r.links = [];
    r.run.summaryJson = {
      stats: { evidence: 1, traces: 2, links: 0, chainSnapshots: 0, identities: 2 },
      connectorErrors: [],
      chainNotes: [],
      chainWarnings: [],
      identities: [
        { key: 'site|jtestowy', platform: 'site', handle: 'jtestowy', name: null, relation: 'PUBLISHER', evidenceIds: ['e1'], urls: [], targetAddress: A, score: { score: 90, band: 'VERY_HIGH' } as never, otherAddresses: [{ chain: 'ETH', address: B, category: 'CEX_CUSTODIAL', excluded: true, evidenceIds: ['e1'] }] },
        { key: 'other|jtestowy', platform: 'other', handle: 'jtestowy', name: null, relation: 'SAME_NICK_OTHER_PLATFORM', evidenceIds: ['e1'], urls: [], targetAddress: null, score: null, otherAddresses: [] },
      ],
    };
    const g = buildGraph(r, { ...all, showSources: false, showCounterparties: false }, labels);
    expect(g.roots).toEqual([`a:ETH:${A}`]);
    expect(g.nodes.filter((x) => x.data.kind === 'identity')).toHaveLength(2);
    expect(g.edges.find((e) => e.data.source === `a:ETH:${A}` && e.data.target === 'p:site|jtestowy')?.data).toMatchObject({ label: '90%', kind: 'published' });
    expect(g.edges.find((e) => e.data.target === 'p:other|jtestowy')?.data).toMatchObject({ excluded: true, label: '?' }); // dashed: possibly another person
    expect(g.nodes.find((x) => x.data.id === `a:ETH:${B}`)?.data.excluded).toBe(true);
  });

  it('an empty run gives an empty graph', () => {
    const r = base();
    r.links = [];
    r.traces = [];
    r.chain = [];
    r.evidence = [];
    expect(buildGraph(r, all, labels)).toEqual({ nodes: [], edges: [], roots: [] });
  });
});
