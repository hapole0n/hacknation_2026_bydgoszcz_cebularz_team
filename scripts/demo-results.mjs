// Runs both demo cases on a running program and writes down every number that the README quotes.
//
//   pnpm demo:results            the demo cases, their timing and the report  (needs the API: `docker compose up` or `pnpm dev`)
//   pnpm demo:results --tests    also runs all test suites and counts them    (needs DATABASE_URL, the build, a Postgres and Chrome)
//
// It writes results.json and fixtures/runs/*.json (the two analyses as the API returned them, used by the web tests and the pictures).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const API = process.env.API_URL ?? 'http://localhost:3000/api';
const REPEATS = 10;
const root = new URL('../', import.meta.url).pathname;
const at = (p) => join(root, p);

async function call(path, method = 'GET', body = method === 'POST' ? {} : undefined) {
  const res = await fetch(`${API}${path}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${await res.text()}`);
  return res;
}
const json = async (...args) => (await call(...args)).json();
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const eur = (v) => Math.round(v * 100) / 100;

const health = await json('/health');
const names = Object.fromEntries(Object.entries(JSON.parse(readFileSync(at('fixtures/addresses.json'), 'utf8'))).filter(([, a]) => a?.address).map(([k, a]) => [a.address, k]));
const nameOf = (address, labels = []) => names[address] ?? labels[0]?.name ?? address;

// ---- the two demo cases -------------------------------------------------------------------------------------------------
mkdirSync(at('fixtures/runs'), { recursive: true });
const runs = {};
for (const variant of ['identifiers', 'address']) {
  const kase = await json(`/demo/case?variant=${variant}`, 'POST');
  runs[variant] = await json(`/cases/${kase.id}/runs`, 'POST', { connectors: ['sandbox'], chain: 'fixture' });
  writeFileSync(at(`fixtures/runs/${variant}.json`), `${JSON.stringify(runs[variant], null, 1)}\n`);
}
const { identifiers: run, address: byAddress } = runs;

const best = new Map();
for (const l of run.links) if (!best.has(l.address.address) || l.score > best.get(l.address.address).score) best.set(l.address.address, l);
const scored = [...best.values()].map((l) => ({
  address: nameOf(l.address.address, l.address.labels),
  chain: l.address.chain,
  score: l.score,
  band: l.band,
  ...(l.excludedReason ? { excludedBy: l.excludedReason, category: l.address.category } : { points: Object.fromEntries(l.breakdownJson.map((b) => [b.ruleId, b.delta])) }),
}));
const attributed = scored.filter((a) => !a.excludedBy).sort((a, b) => b.score - a.score);

// ---- time of one analysis: a copy of the demo case, analysed again and again, then deleted --------------------------
const demo = JSON.parse(readFileSync(at('fixtures/demo-case.json'), 'utf8')).identifiers;
const copy = await json('/cases', 'POST', { ...demo, title: 'Pomiar czasu analizy' });
const ms = [];
for (let i = 0; i < REPEATS; i++) {
  const t0 = performance.now();
  const again = await json(`/cases/${copy.id}/runs`, 'POST', { connectors: ['sandbox'], chain: 'fixture' });
  ms.push(performance.now() - t0);
  const scores = (r) => JSON.stringify(r.links.map((l) => [l.identifier.type, l.identifier.value, l.address.address, l.score]).sort());
  if (scores(again) !== scores(run)) throw new Error('the same input gave different scores');
}
await call(`/cases/${copy.id}`, 'DELETE');

// ---- the report -----------------------------------------------------------------------------------------------------------
const report = await json(`/runs/${run.run.id}/report`);
const pdf = Buffer.from(await (await call(`/runs/${run.run.id}/report.pdf`)).arrayBuffer());
const pdfPages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;

const rules = readFileSync(at('config/scoring-rules.v1.yaml'), 'utf8');
const count = (re) => (rules.match(re) ?? []).length;
const cashOut = run.chain
  .filter((c) => c.indicators.cashOut.detected)
  .map((c) => ({
    address: nameOf(c.address.address),
    transfers: c.indicators.cashOut.endpoints.reduce((n, e) => n + e.count, 0),
    pln: c.indicators.cashOut.totalPln,
    eur: eur(c.indicators.cashOut.totalEur),
    thresholdsCrossedEur: c.indicators.thresholds.filter((t) => t.singleCrossedAt || t.cumulativeCrossedAt).map((t) => t.eur),
  }));

const results = {
  measuredAt: new Date().toISOString(),
  machine: `${cpus().length} cores, ${cpus()[0].model.trim()}, Node.js ${process.version}`,
  appVersion: run.run.appVersion,
  rulesVersion: health.rulesVersion,
  rules: { base: count(/^\s+[A-Z0-9_]+:\s+\{ score:/gm), modifiers: count(/^\s+- \{ id: \w+,\s+delta:/gm), exclusions: count(/^\s+- \{ id: EXCL_/gm) },
  demoCase: {
    identifiers: demo.identifiers.length,
    pages: run.evidence.length,
    traces: run.traces.length,
    addressesFound: new Set(run.traces.map((t) => t.address)).size,
    attributed,
    atLeast80: attributed.filter((a) => a.score >= 80).length,
    rejected: scored.filter((a) => a.excludedBy),
    links: run.links.length,
    excludedLinks: run.links.filter((l) => l.excludedReason).length,
    cashOut,
  },
  addressCase: {
    publishers: byAddress.run.summaryJson.identities.filter((i) => i.relation === 'PUBLISHER').map((i) => ({ account: i.handle ?? i.name, platform: i.platform, score: i.score?.score ?? null })),
    sameNickElsewhere: byAddress.run.summaryJson.identities.filter((i) => i.relation !== 'PUBLISHER').length,
  },
  timeOfOneAnalysisMs: { runs: REPEATS, median: Math.round(median(ms)), min: Math.round(Math.min(...ms)), max: Math.round(Math.max(...ms)), note: 'local synthetic pages and histories, NBP rates already in the database' },
  report: { sections: report.doc.sections.length, pdfPages, pdfKB: Math.round(pdf.length / 1000) },
};

const assets = at('apps/web/dist/assets');
if (existsSync(assets)) {
  const js = readdirSync(assets).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(assets, f)));
  results.webBundleKB = { js: Math.round(js.reduce((n, b) => n + b.length, 0) / 1000), jsGzip: Math.round(js.reduce((n, b) => n + gzipSync(b).length, 0) / 1000) };
}

// ---- the tests ------------------------------------------------------------------------------------------------------------
const previous = existsSync(at('results.json')) ? JSON.parse(readFileSync(at('results.json'), 'utf8')) : {};
if (process.argv.includes('--tests')) {
  const out = mkdtempSync(join(tmpdir(), 'kropka-'));
  const tests = {};
  for (const name of ['core', 'web', 'api']) {
    const file = join(out, `${name}.json`);
    const t0 = performance.now();
    spawnSync('pnpm', ['--filter', `@kropka/${name}`, 'exec', 'vitest', 'run', '--reporter=json', `--outputFile=${file}`], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
    const r = JSON.parse(readFileSync(file, 'utf8'));
    // the documentation tests compare the README with this very file, so they may fail until the README has the new numbers
    const failed = r.testResults.flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => ({ file: t.name, title: a.fullName })));
    if (failed.some((f) => !f.file.endsWith('docs.test.ts'))) throw new Error(`${name}: failed tests:\n${failed.map((f) => f.title).join('\n')}`);
    if (failed.length > 0) console.error(`update the README, then run the tests again: ${failed.map((f) => f.title).join('; ')}`);
    tests[name] = { passed: r.numPassedTests + failed.length, skipped: r.numPendingTests + (r.numTodoTests ?? 0), seconds: Math.round((performance.now() - t0) / 100) / 10 };
  }
  tests.passed = tests.core.passed + tests.web.passed + tests.api.passed;
  const browser = spawnSync('node', ['scripts/with-program.mjs', 'node', '--test', '--test-reporter=tap', 'e2e/demo.test.mjs'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  if (browser.status !== 0) throw new Error(`the browser test failed:\n${browser.stdout}`);
  tests.browser = { passed: Number(/^# pass (\d+)/m.exec(browser.stdout)[1]) };
  results.tests = tests;
} else if (previous.tests) results.tests = previous.tests;

writeFileSync(at('results.json'), `${JSON.stringify(results, null, 2)}\n`);
console.log(JSON.stringify(results, null, 2));
