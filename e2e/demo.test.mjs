// The demo case in a real browser, from the form to the PDF: `pnpm test:e2e` (needs `pnpm build`, a PostgreSQL and Chrome).
// The expected scores come from fixtures/expected.json, not from an earlier run of the program.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';

const { WEB_URL } = process.env;
if (!WEB_URL) throw new Error('WEB_URL is missing: start this file with `pnpm test:e2e`');
const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const addresses = read('fixtures/addresses.json');
const expected = read('fixtures/expected.json');
const short = (a) => `${a.slice(0, 8)}…${a.slice(-5)}`; // as in apps/web/src/lib/format.ts
/** The best score of every address that is not ruled out, the highest first. */
const bestScores = () => {
  const best = new Map();
  for (const l of expected.links) if (l.band !== 'EXCLUDED') best.set(l.address, Math.max(l.score, best.get(l.address) ?? 0));
  return [...best.values()].sort((a, b) => b - a);
};

let browser;
let page;
let run; // path of the first analysis
const problems = [];
const foreign = [];

before(async () => {
  browser = await chromium.launch({ channel: 'chrome', args: ['--no-proxy-server'] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-GB', timezoneId: 'Europe/Warsaw' });
  page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('request', (r) => /^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(WEB_URL).origin && foreign.push(r.url()));
  await page.goto(WEB_URL);
  await page.getByRole('button', { name: 'EN', exact: true }).first().click();
});
after(() => browser?.close());

test('the form recognises a nick, an e-mail and a messenger name', async () => {
  await page.locator('#q').fill('jtestowy, jan.testowy@example.org, @jtestowy_pl');
  for (const kind of ['[FORUM NICK]', '[E-MAIL ADDRESS]', '[MESSENGER (TELEGRAM ETC.)]']) await page.getByText(kind).first().waitFor();
});

test('the analysis gives the expected scores and rules four addresses out', async () => {
  await page.getByRole('button', { name: 'Start the analysis (Enter)' }).click();
  await page.waitForURL(/\/runs\//);
  await page.locator('#dlaczego').waitFor();
  run = new URL(page.url()).pathname;
  const rows = await page.locator('section', { has: page.locator('#adresy') }).last().locator('div:has(> button[aria-pressed])').allInnerTexts();
  const shown = rows.map((r) => Number(/\d+/.exec(r)?.[0]));
  assert.deepEqual(shown, bestScores());
  await page.getByText('Excluded from attribution to a person (4)').first().waitFor();
});

test('the taskbar calls the data synthetic on a synthetic run and nowhere else', async () => {
  const bar = page.locator('footer', { hasText: 'Powered by Etherscan.io APIs' });
  await bar.getByText('PROTOTYPE, SYNTHETIC DATA').waitFor();
  const other = await page.context().newPage();
  // the same run as if its transfers had come from the live blockchains
  await other.route('**/api/runs/*', async (route) => {
    const answer = await (await route.fetch()).json();
    answer.run.paramsJson.chain = 'live';
    await route.fulfill({ json: answer });
  });
  const otherBar = other.locator('footer', { hasText: 'Powered by Etherscan.io APIs' });
  for (const path of [run, '/']) {
    await other.goto(`${WEB_URL}${path}`);
    await (path === '/' ? other.locator('#q') : other.locator('#dlaczego')).waitFor();
    assert.match(await otherBar.innerText(), /PROTOTYPE(?!, SYNTHETIC)/);
  }
  await other.close();
});

test('a score opens its reasons, and the points add up', async () => {
  await page.locator('button', { hasText: 'Reasoning' }).nth(4).click();
  const text = await page.locator('section, aside, div', { has: page.locator('#dlaczego') }).last().innerText();
  for (const part of ['+50', '-10', '-20', 'ADDRESS_MULTI_IDENTITY', '= 20']) assert.ok(text.replace(/\u2212/g, '-').includes(part), `${part} is missing in:\n${text}`);
});

test('the graph leads to the address card with the money in PLN', async () => {
  await page.keyboard.press('F6');
  await page.locator('[data-testid="graph-canvas"] g[role=button]', { hasText: addresses.T1.address.slice(0, 8) }).click();
  await page.getByRole('button', { name: 'Show the address card' }).click();
  await page.locator('#progi').waitFor();
  assert.equal(await page.getByTestId('address-full').innerText(), addresses.T1.address);
  await page.getByText('PLN 68,800.35').first().waitFor();
});

test('the report has 12 chapters and comes as a PDF', async () => {
  await page.goto(`${WEB_URL}${run}/report`);
  await page.locator('article').waitFor();
  assert.equal(await page.locator('article section[id^="sec-"]:not(#sec-glossary)').count(), 12);
  const pdf = await page.request.get(`${WEB_URL}/api${run}/report.pdf`);
  assert.equal((await pdf.body()).subarray(0, 5).toString(), '%PDF-');
});

test('a replaced address on the profile page is reported by the next analysis', async () => {
  const demo = await (await page.request.post(`${WEB_URL}/api/demo/case`)).json();
  await page.goto(`${WEB_URL}/cases/${demo.id}`);
  const again = page.getByRole('button', { name: 'Run now' }).first();
  await again.click();
  await page.waitForURL(/\/runs\//);
  await page.goto(`${WEB_URL}/cases/${demo.id}`);
  await page.getByRole('button', { name: 'Demo: simulate change' }).click();
  await page.getByText('now shows a NEW (synthetic) address').waitFor();
  await again.click();
  await page.waitForURL(/\/runs\//);
  const changes = page.locator('section', { has: page.locator('#zmiany') }).last();
  await changes.getByText(short(addresses.A1.address)).first().waitFor();
  assert.match(await changes.innerText(), new RegExp(`${short(addresses.A1.address)} → ETH ${short(addresses.A2.address)}`));
});

test('no screen of a run is wider than a phone of 390 pixels', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['', '/graph', `/address/TRON/${addresses.T1.address}`, '/report']) {
    await page.goto(`${WEB_URL}${run}${path}`);
    await page.locator('main h1, main h2, article').first().waitFor();
    await page.waitForTimeout(300);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(wide <= 390, `${path || 'result'}: ${wide} px`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/phone${path.slice(0, 5).replace('/', '-')}.png`, fullPage: true });
  }
});

test('the page asks nobody but the program and reports no errors', () => {
  assert.deepEqual(foreign, []);
  assert.deepEqual(problems, []);
});
