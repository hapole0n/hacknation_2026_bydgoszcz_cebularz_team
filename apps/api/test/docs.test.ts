import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { EgressConfig } from '../src/egress/egress.client.js';
import { repoPath } from '../src/paths.js';

/** The documentation is tested like code: links lead somewhere, numbers come from results.json, tables say what the configuration says. */
const read = (p: string) => readFileSync(repoPath(p), 'utf8');
const DOCS = ['README.md', 'README.pl.md', 'CHANGELOG.md', 'SECURITY.md', 'LICENSES.md', ...['architecture', 'confidence-score', 'ethics-and-law', 'interface', 'requirements', 'sources'].map((d) => `docs/${d}.md`)];
const results = JSON.parse(read('results.json'));
const en = (n: number, digits = 2) => n.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const pl = (n: number, digits = 2) => n.toLocaleString('pl-PL', { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: 'always' }).replace(/\s/g, ' ');
/** Rows of the first table after a heading or a line, as cells without code marks. */
const table = (text: string, after: string) => {
  const from = text.slice(text.indexOf(after));
  const rows = from.slice(from.search(/^\|/m)).split('\n');
  return rows.slice(0, rows.findIndex((r) => !r.startsWith('|'))).slice(2).map((r) => r.split('|').slice(1, -1).map((c) => c.replaceAll('`', '').trim()));
};

describe('links and pictures', () => {
  it.each(DOCS)('%s: every relative link and picture exists', (doc) => {
    const text = read(doc);
    const targets = [...text.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]!).filter((t) => !/^(https?:|mailto:|#)/.test(t));
    for (const t of targets) expect(existsSync(repoPath(normalize(join(dirname(doc), t.split('#')[0]!)))), t).toBe(true);
  });

  it('every picture has a description', () => {
    for (const doc of DOCS) for (const m of read(doc).matchAll(/!\[([^\]]*)\]/g)) expect(m[1]!.length, `${doc}: ${m[0]}`).toBeGreaterThan(1);
  });
});

describe('the two READMEs', () => {
  const [a, b] = [read('README.md'), read('README.pl.md')];
  it('link to each other in the first line and have the same shape', () => {
    expect(a.split('\n')[0]).toContain('](README.pl.md)');
    expect(b.split('\n')[0]).toContain('](README.md)');
    const shape = (t: string) => ({ chapters: t.match(/^## /gm)?.length, tableRows: t.match(/^\|/gm)?.length, points: t.match(/^- /gm)?.length, pictures: t.match(/^!\[/gm)?.length, blocks: t.match(/^```/gm)?.length });
    expect(shape(b)).toEqual(shape(a));
    for (const t of [a, b]) expect(t.split('\n').length).toBeLessThan(220);
  });

  it('quote the numbers of results.json', () => {
    const d = results.demoCase;
    const scores = d.attributed.map((x: { score: number }) => x.score);
    const accounts = results.addressCase.publishers.map((x: { score: number }) => x.score).sort((x: number, y: number) => y - x);
    const seconds = results.timeOfOneAnalysisMs.median / 1000;
    const rules = results.rules.base + results.rules.modifiers + results.rules.exclusions;
    for (const [text, and, money, dec] of [[a, 'and', (n: number) => `PLN ${en(n)}`, en], [b, 'i', (n: number) => `${pl(n)} zł`, pl]] as const) {
      const [row] = [table(text, and === 'and' ? '## Results' : '## Wyniki')];
      const cell = (i: number) => row[i]![1]!;
      expect(cell(0)).toMatch(new RegExp(`^${d.pages}, `));
      expect(cell(1)).toMatch(new RegExp(`^${d.addressesFound}, `));
      expect(cell(2)).toBe(`${scores.length}, ${and === 'and' ? 'with scores' : 'z ocenami'} ${scores.slice(0, -1).join(', ')} ${and} ${scores.at(-1)}`);
      expect(cell(3)).toMatch(new RegExp(`^${d.rejected.length}: `));
      expect(cell(4)).toMatch(new RegExp(`^${d.cashOut.length}: `));
      for (const c of d.cashOut) expect(cell(4)).toContain(money(c.pln));
      expect(cell(5)).toMatch(new RegExp(`^${accounts.length} .*${accounts.slice(0, -1).join(', ')} ${and} ${accounts.at(-1)}$`));
      expect(cell(6)).toMatch(new RegExp(`^${dec(seconds, 1).replace('.', '\\.')} s, .* ${results.timeOfOneAnalysisMs.runs} `));
      expect(cell(7)).toMatch(new RegExp(`^${results.report.sections} .*, ${results.report.pdfPages} `));
      expect(cell(8)).toMatch(new RegExp(`^${results.tests.passed} .*, ${results.tests.api.skipped} `));
      expect(cell(9)).toMatch(new RegExp(`^${results.tests.browser.passed} `));
      expect(text).toContain(`${rules} ${and === 'and' ? 'written rules' : 'spisanych reguł'}`);
      expect(text).toContain(`${results.webBundleKB.js} kB`);
    }
  });
});

describe('the documents say what the configuration says', () => {
  const rules = parse(read('config/scoring-rules.v1.yaml'));

  it('confidence-score.md has every rule with its points, and the version', () => {
    const doc = read('docs/confidence-score.md');
    expect(doc).toContain(`version ${rules.version}`);
    const rows = new Map(table(doc, '**2. Modifiers.**').map((r) => [r[0]!, Number(r[1])]));
    expect(Object.fromEntries(rows)).toEqual(Object.fromEntries(rules.modifiers.map((m: { id: string; delta: number }) => [m.id, m.delta])));
    for (const e of rules.exclusions) expect(doc).toContain(`\`${e.id}\``);
    expect(new Set(table(doc, '**1. Points for the source.**').map((r) => Number(r[1])))).toEqual(new Set(Object.values(rules.base).map((x) => (x as { score: number }).score)));
  });

  it('ethics-and-law.md lists exactly the hosts of the allowlist', () => {
    const hosts = table(read('docs/ethics-and-law.md'), '## Where requests can go').flatMap((r) => r[0]!.split(', '));
    expect(hosts.sort()).toEqual(new EgressConfig().allowlist.map((h) => h.host).sort());
  });

  it('sources.md gives the right number of labels in every list', () => {
    for (const [file, n] of table(read('docs/sources.md'), '## What an address is').map((r) => [r[0]!, Number(r[1])] as const)) expect(JSON.parse(read(`config/labels/${file}`)).entries, file).toHaveLength(n);
  });

  it('requirements.md has one row for every acceptance test', () => {
    const tested = [...new Set([...read('apps/api/test/zadanie.acceptance.test.ts').matchAll(/it\('(Z-\d\d)/g)].map((m) => m[1]!))].sort();
    expect(table(read('docs/requirements.md'), '# Requirements').map((r) => r[0])).toEqual(tested);
  });
});

it('no long dash, short dash or middle dot in any text of the repository (LICENSE keeps the wording of the event)', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: repoPath('.'), encoding: 'utf8' }).split('\n');
  const texts = files.filter((f) => /\.(md|ts|tsx|mjs|py|ya?ml|json|css|html|eml|prisma|srt|example)$/.test(f) && f !== 'pnpm-lock.yaml' && existsSync(repoPath(f)));
  expect(texts.length).toBeGreaterThan(100);
  const found = texts.flatMap((f) => read(f).split('\n').flatMap((l, i) => (/[\u2013\u2014\u00b7]/.test(l) ? [`${f}:${i + 1}`] : [])));
  expect(found).toEqual([]);
});
