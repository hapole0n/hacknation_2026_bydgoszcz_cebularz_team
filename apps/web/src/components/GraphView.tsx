import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Band, EvidenceDto, RunResults } from '@/api/types';
import { EvidenceItem } from '@/components/Ledger';
import { CategoryTag } from '@/components/shared';
import { BevelButton, CheckField, GroupBox, SunkenPanel } from '@/components/win/controls';
import { GRAPH_COLOR as C } from '@/lib/bands';
import { formatPlnInt } from '@/lib/format';
import { buildGraph, type GraphEdge, type GraphNode } from '@/lib/graph';
import { FONT_PX, LABEL_PX, layoutGraph, type PlacedNode, type Wire } from '@/lib/graph-layout';

type NodeData = GraphNode['data'];
/** Categories of cash-out services: their boxes use the alert colour. */
const CASH_CATEGORIES = ['CEX_CUSTODIAL', 'CEX_DEPOSIT', 'CASP_KANTOR', 'PAYMENT_GATEWAY', 'CRYPTO_CARD'];

function boxStyle(n: NodeData): { fill: string; stroke: string; text: string; width: number; dash?: string } {
  if (n.excluded) return { fill: C.paper, stroke: C.alert, text: C.alert, width: 2, dash: '4 3' };
  switch (n.kind) {
    case 'identifier':
      return { fill: C.navy, stroke: C.navy, text: C.paper, width: 1 };
    case 'identity':
      return { fill: C.face, stroke: C.navy, text: C.ink, width: 2 };
    case 'address':
      return { fill: C.paper, stroke: C.navy, text: C.ink, width: 2 };
    case 'counterparty':
      return { fill: C.paper, stroke: CASH_CATEGORIES.includes(String(n.category)) ? C.alert : C.shadow, text: C.ink, width: 2 };
    case 'others':
      return { fill: C.face, stroke: C.shadow, text: C.ink, width: 1 };
    case 'source':
      return { fill: C.paper, stroke: C.shadow, text: C.ink, width: 1 };
  }
}

function wireStyle(e: GraphEdge['data']): { stroke: string; width: number; dash?: string } {
  if (e.excluded) return { stroke: C.alert, width: 1, dash: '4 3' };
  if (e.kind === 'linked' || e.kind === 'published') return { stroke: C.navy, width: 2 };
  return e.kind === 'transfer' ? { stroke: C.ink, width: 1 } : { stroke: C.rule, width: 1 };
}

/** A small filled arrow head at the end of a wire; money points to whoever received it. */
function Head({ at, from, color }: { at: [number, number]; from: [number, number]; color: string }) {
  const dir = Math.sign(at[0] - from[0]) || 1;
  return <path d={`M${at[0]} ${at[1]} l${-7 * dir} -4 v8 z`} fill={color} />;
}

function WireView({ wire, faded }: { wire: Wire; faded: boolean }) {
  const s = wireStyle(wire.edge);
  const p = wire.points;
  const money = wire.edge.kind === 'transfer';
  return (
    <g opacity={faded ? 0.2 : 1}>
      <polyline points={p.map((q) => q.join(',')).join(' ')} fill="none" stroke={s.stroke} strokeWidth={s.width} strokeDasharray={s.dash} />
      {money && wire.edge.dir !== 'in' && <Head at={p[p.length - 1]!} from={p[p.length - 2]!} color={s.stroke} />}
      {money && wire.edge.dir !== 'out' && <Head at={p[0]!} from={p[1]!} color={s.stroke} />}
    </g>
  );
}

function LabelView({ wire, faded }: { wire: Wire; faded: boolean }) {
  if (!wire.label) return null;
  const { x, y, w, text } = wire.label;
  return (
    <g opacity={faded ? 0.2 : 1}>
      <rect x={x - w / 2} y={y - 7} width={w} height={14} fill={C.paper} />
      <text x={x} y={y + LABEL_PX * 0.35} textAnchor="middle" fontSize={LABEL_PX} fill={wire.edge.excluded ? C.alert : C.ink}>
        {text}
      </text>
    </g>
  );
}

function NodeView({ placed, selected, faded, onSelect, name }: { placed: PlacedNode; selected: boolean; faded: boolean; onSelect: () => void; name: string }) {
  const { node, x, y, w, h, lines } = placed;
  const s = boxStyle(node);
  return (
    <g
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`${name}: ${node.label}${node.sub ? `, ${node.sub}` : ''}`}
      className="cursor-pointer outline-none [&:focus-visible>.ring]:opacity-100"
      opacity={faded ? 0.35 : 1}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onSelect();
      }}
    >
      <rect className={`ring ${selected ? 'opacity-100' : 'opacity-0'}`} x={x - 3.5} y={y - 3.5} width={w + 7} height={h + 7} fill="none" stroke={C.ink} strokeWidth={1} strokeDasharray="1 1" />
      <rect x={x + s.width / 2} y={y + s.width / 2} width={w - s.width} height={h - s.width} fill={s.fill} stroke={s.stroke} strokeWidth={s.width} strokeDasharray={s.dash} />
      {lines.map((line, i) => (
        <text key={i} x={x + w / 2} y={y + 5 + 15 * i + 11.5} textAnchor="middle" fontSize={FONT_PX} fontWeight={i === 0 && node.kind !== 'source' ? 600 : 400} fill={s.text}>
          {line}
        </text>
      ))}
    </g>
  );
}

/** The link graph: identifiers, addresses, sources and counterparties in columns. Select a box (mouse, Tab and Enter) for its details. */
export function GraphView({ results, onOpenAddress }: { results: RunResults; onOpenAddress: (key: string) => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [opts, setOpts] = useState({ showExcluded: true, showCounterparties: true, showSources: true });
  const [picked, setPicked] = useState<string | null>(null);

  const layout = useMemo(
    () =>
      layoutGraph(
        buildGraph(results, opts, {
          others: (count) => t('graph.others', { count }),
          pln: (v) => formatPlnInt(v, lang),
          category: (c) => t(`categoryTags.${c}`, { defaultValue: c }),
          unvalued: t('address.noValuation'),
        }),
      ),
    [results, opts, lang, t],
  );
  const selected = layout.nodes.find((n) => n.node.id === picked)?.node ?? null;
  const touches = (e: GraphEdge['data']) => !selected || e.source === selected.id || e.target === selected.id;
  const near = new Set(selected ? [selected.id, ...layout.wires.filter((w) => touches(w.edge)).flatMap((w) => [w.edge.source, w.edge.target])] : []);

  return (
    <div className="flex flex-col gap-3.5">
      <p className="m-0 max-w-[100ch] text-[14px] leading-relaxed">{t('graph.lead')}</p>
      <div className="flex flex-wrap items-center gap-x-6">
        {(['showExcluded', 'showCounterparties', 'showSources'] as const).map((k) => (
          <CheckField key={k} id={`g-${k}`} checked={opts[k]} onChange={(v) => setOpts((o) => ({ ...o, [k]: v }))}>
            {t(`graph.${k}`)}
          </CheckField>
        ))}
      </div>

      <SunkenPanel className="overflow-auto">
        {layout.nodes.length === 0 ? (
          <p className="m-0 p-10 text-center text-[14px] text-sub">{t('graph.empty')}</p>
        ) : (
          <svg width={layout.width} height={layout.height} role="group" aria-label={t('graph.title')} data-testid="graph-canvas" className="mx-auto block select-none" onClick={(e) => e.target === e.currentTarget && setPicked(null)}>
            {layout.wires.map((w) => <WireView key={w.edge.id} wire={w} faded={!touches(w.edge)} />)}
            {layout.wires.map((w) => <LabelView key={w.edge.id} wire={w} faded={!touches(w.edge)} />)}
            {layout.nodes.map((n) => (
              <NodeView key={n.node.id} placed={n} name={t(`graph.kind.${n.node.kind}`)} selected={n.node.id === picked} faded={!!selected && !near.has(n.node.id)} onSelect={() => setPicked((p) => (p === n.node.id ? null : n.node.id))} />
            ))}
          </svg>
        )}
      </SunkenPanel>

      <div className="flex flex-wrap items-start gap-[22px]">
        <GroupBox id="g-details" title={t('graph.details')} className="min-w-0 flex-[2_1_420px]">
          <div aria-live="polite">{selected ? <NodeDetails node={selected} results={results} onOpenAddress={onOpenAddress} /> : <p className="m-0 text-[14px] text-sub">{t('graph.selectHint')}</p>}</div>
        </GroupBox>
        <Legend />
      </div>
    </div>
  );
}

function Legend() {
  const { t } = useTranslation();
  const sw = 'inline-block';
  const items: [string, React.ReactNode][] = [
    ['identifier', <span key="a" className={`${sw} h-3.5 w-6 bg-navy`} />],
    ['identity', <span key="a" className={`${sw} h-3.5 w-6 border-2 border-navy bg-face`} />],
    ['source', <span key="a" className={`${sw} h-3.5 w-6 border border-shadow bg-paper`} />],
    ['address', <span key="a" className={`${sw} h-3.5 w-6 border-2 border-navy bg-paper`} />],
    ['counterparty', <span key="a" className={`${sw} h-3.5 w-6 border-2 border-alert bg-paper`} />],
    ['linked', <span key="a" className={`${sw} h-0 w-6 border-t-[3px] border-navy`} />],
    ['mentioned', <span key="a" className={`${sw} h-0 w-6 border-t border-rule`} />],
    ['transfer', <span key="a" className={`${sw} h-0 w-6 border-t border-ink`} />],
    ['excluded', <span key="a" className={`${sw} h-3.5 w-6 border-2 border-dashed border-alert bg-paper`} />],
  ];
  return (
    <GroupBox id="g-legend" title={t('graph.legend')} className="min-w-0 flex-[3_1_560px]">
      <ul className="m-0 grid list-none gap-x-6 gap-y-1.5 p-0 text-[12px] sm:grid-cols-2">
        {items.map(([k, swatch]) => (
          <li key={k} className="flex items-center gap-2">
            <span className="flex w-7 justify-center">{swatch}</span>
            {t(`graph.legendItems.${k}`)}
          </li>
        ))}
      </ul>
    </GroupBox>
  );
}

function NodeDetails({ node: d, results, onOpenAddress }: { node: NodeData; results: RunResults; onOpenAddress: (key: string) => void }) {
  const { t } = useTranslation();
  const evidence = new Map<string, EvidenceDto>(results.evidence.map((e) => [e.id, e]));
  let body: React.ReactNode = null;

  if (d.kind === 'identifier') {
    const link = results.links.find((l) => l.identifier.id === d.ref);
    body = link && <p className="m-0 text-[14px]">{t(`identifierTypes.${link.identifier.type}`)}: <b>{link.identifier.value}</b></p>;
  } else if (d.kind === 'source') {
    const ev = evidence.get(d.ref);
    body = ev && <EvidenceItem evidence={ev} />;
  } else if (d.kind === 'identity') {
    const id = results.run.summaryJson?.identities.find((i) => i.key === d.ref);
    body = id && (
      <div className="flex flex-col gap-1 text-[14px]">
        <p className="m-0 font-semibold">{id.handle ?? id.name} <span className="font-normal text-sub">({id.platform})</span></p>
        <p className="m-0 text-sub">{t(`identities.relation.${id.relation}`)}</p>
        {id.score && <p className="m-0">{t('graph.bestScore')}: <b>{id.score.score}</b>, {t(`bandNames.${id.score.band as Band}`)}</p>}
      </div>
    );
  } else if (d.kind === 'address' || d.kind === 'counterparty') {
    const [chain, ...rest] = d.ref.split(':');
    const address = rest.join(':');
    body = (
      <div className="flex flex-col gap-2 text-[14px]">
        <p className="m-0 font-semibold [overflow-wrap:anywhere]">{address}</p>
        <p className="m-0 text-sub">{t(`chains.${chain}`, { defaultValue: chain })}</p>
        {d.category && <p className="m-0"><CategoryTag category={String(d.category)} /></p>}
        {d.score !== undefined && d.band && <p className="m-0">{t('graph.bestScore')}: <b>{d.score}</b>, {t(`bandNames.${d.band}`)}</p>}
        {d.excluded && <p className="m-0 text-alert">{t('graph.excludedNote')}</p>}
        <div>
          <BevelButton compact onClick={() => onOpenAddress(d.ref)}>{t('graph.openAddress')}</BevelButton>
        </div>
      </div>
    );
  } else {
    body = <p className="m-0 text-[14px]">{d.label}</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-[12px] text-sub">{t(`graph.kind.${d.kind}`)}</p>
      {body}
    </div>
  );
}
