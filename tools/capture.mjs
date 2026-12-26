// Drives the running program with a real browser and saves what it shows: the frames of the demo film and the screenshots.
//
//   node tools/capture.mjs film    en build/film-en      (then: python tools/make_assets.py demo en build/film-en)
//   node tools/capture.mjs screens en docs/assets/screens
//
// Needs the program on WEB_URL (default http://localhost:5173), an empty database (so that the case number is KR/YYYY/0001) and Chrome.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const [what = 'film', lang = 'en', out = 'build/film'] = process.argv.slice(2);
const WEB = process.env.WEB_URL ?? 'http://localhost:5173';
const SIZE = what === 'film' ? { width: 1104, height: 700 } : { width: 1280, height: 860 };
const PERSON = 'jtestowy, jan.testowy@example.org, @jtestowy_pl'; // the synthetic person of the demo case
const A1 = '0x8ae181fBc9E8Ce4f43cd993F03fDbD25070b3A47';
const say = (en, pl) => (lang === 'pl' ? pl : en);

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-proxy-server'] });
const context = await browser.newContext({ viewport: SIZE, locale: lang === 'pl' ? 'pl-PL' : 'en-GB', timezoneId: 'Europe/Warsaw' });
const page = await context.newPage();
const problems = [];
page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
page.on('pageerror', (e) => problems.push(e.message));
await page.goto(WEB);
await page.getByRole('button', { name: lang.toUpperCase(), exact: true }).first().click();
/** No blinking caret and no transitions; in the film the page is drawn a little smaller, so that a table fits into the picture. */
const dress = () => page.addStyleTag({ content: `*{caret-color:transparent!important;transition:none!important;animation:none!important}${what === 'film' ? 'html{zoom:.88}' : ''}` });
await dress();
const settle = (ms = 250) => page.waitForTimeout(ms);

if (what === 'screens') {
  await page.locator('#q').fill(PERSON);
  await shot('1-start', 860);
  await analyse();
  await shot('2-result', 1240);
  const run = new URL(page.url()).pathname;
  await open(`${run}/graph`, page.locator('[data-testid="graph-canvas"]'));
  await shot('3-graph', 1180);
  await open(`${run}/address/ETH/${A1}`, page.locator('#progi'));
  await shot('4-address', 1240);
  await open(`${run}/report`, page.locator('article'));
  await shot('5-report', 1100);
  await open('/audit', page.locator('table'));
  await shot('6-request-log', 860);
} else {
  await film();
}
if (problems.length > 0) throw new Error(`the page reported errors:\n${problems.join('\n')}`);
await browser.close();

async function open(path, ready) {
  await page.goto(`${WEB}${path}`);
  await ready.first().waitFor();
}
async function shot(name, height) {
  await page.setViewportSize({ width: SIZE.width, height });
  await settle(600);
  await page.screenshot({ path: join(out, `${name}.${lang}.png`) });
  console.log(`${name}.${lang}.png`);
}
async function analyse(meanwhile) {
  await page.getByRole('button', { name: say('Start the analysis (Enter)', 'Rozpocznij analizę (Enter)') }).click();
  await meanwhile?.();
  await page.waitForURL(/\/runs\//, { timeout: 60_000 });
  await page.locator('#dlaczego').waitFor();
  await settle(400);
}

// ---- the film: a list of pictures, how long each stays, the pointer and the line in the status bar --------------------
async function film() {
  const frames = [];
  let pointer = [560, 520];
  let step = '';
  const keep = async (ms) => {
    const file = `${String(frames.length).padStart(4, '0')}.png`;
    await page.screenshot({ path: join(out, file) });
    frames.push({ file, ms, pointer: pointer.map(Math.round), step });
  };
  /** Moves the pointer in a few frames; the last one is where it will click. */
  const move = async (x, y, n = 5) => {
    const [x0, y0] = pointer;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const e = t * t * (3 - 2 * t);
      pointer = [x0 + (x - x0) * e, y0 + (y - y0) * e];
      await page.mouse.move(...pointer);
      await keep(90);
    }
  };
  const moveTo = async (locator, dx = 0.5, dy = 0.6) => {
    const b = await locator.boundingBox();
    await move(b.x + b.width * dx, b.y + b.height * dy);
  };
  const click = async (locator, dx, dy) => {
    await moveTo(locator, dx, dy);
    await locator.click();
    await settle();
  };
  const scroll = async (dy, n = 8) => {
    const from = await page.evaluate(() => scrollY);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      await page.evaluate((y) => scrollTo(0, y), Math.round(from + dy * t * t * (3 - 2 * t)));
      await keep(90);
    }
  };
  const scrollTo = async (locator, top = 90, n = 8) => {
    const b = await locator.boundingBox();
    await scroll(Math.round(b.y - top), n);
  };

  step = say('1 of 6: what is known about the person', '1 z 6: co wiadomo o osobie');
  await keep(700);
  await click(page.locator('#q'), 0.8, 0.75);
  for (let i = 4; i < PERSON.length + 4; i += 4) {
    await page.locator('#q').fill(PERSON.slice(0, i));
    await settle(60);
    await keep(110);
  }
  await keep(1100);

  await moveTo(page.getByRole('button', { name: say('Start the analysis (Enter)', 'Rozpocznij analizę (Enter)') }));
  await analyse(() => settle(120).then(() => keep(700)));
  step = say('2 of 6: 13 pages, 10 addresses, 3 of them at 95 or more', '2 z 6: 13 stron, 10 adresów, 3 z oceną od 95');
  await keep(2300);
  await scrollTo(page.locator('#adresy'), 60);
  await keep(1500);
  step = say('3 of 6: every point of the score has a reason and evidence', '3 z 6: każdy punkt oceny ma uzasadnienie i dowód');
  await click(page.locator('#dlaczego ~ div details summary').first());
  await keep(2300);
  await scroll(-10, 1);
  await click(page.locator('button', { hasText: say('Reasoning', 'Uzasadnienie') }).nth(3));
  await keep(2300);

  step = say('4 of 6: person, addresses, pages and money in one graph', '4 z 6: osoba, adresy, strony i pieniądze na jednym grafie');
  await page.keyboard.press('F6');
  await page.locator('[data-testid="graph-canvas"]').waitFor();
  await page.evaluate(() => scrollTo(0, 0));
  await settle(400);
  await scrollTo(page.locator('[data-testid="graph-canvas"]'), 14, 6);
  await keep(1900);
  await click(page.locator('[data-testid="graph-canvas"] g[role=button]', { hasText: 'TEonzwFM' }));
  await keep(2200);

  step = say('5 of 6: transfers in PLN at the NBP rate of the business day before', '5 z 6: przelewy w PLN po kursie NBP z poprzedniego dnia roboczego');
  await scrollTo(page.getByRole('button', { name: say('Show the address card', 'Pokaż kartę adresu') }), 420, 6);
  await click(page.getByRole('button', { name: say('Show the address card', 'Pokaż kartę adresu') }));
  await page.locator('#progi').waitFor();
  await page.evaluate(() => scrollTo(0, 0));
  await settle(400);
  await keep(1900);
  await scroll(430);
  await keep(2300);

  step = say('6 of 6: report with facts, calculations and conclusions apart', '6 z 6: raport, osobno fakty, obliczenia i wnioski');
  await page.goto(`${new URL(page.url()).origin}${new URL(page.url()).pathname.replace(/\/address\/.*/, '/report')}`);
  await page.locator('article').waitFor();
  await dress();
  await settle(700);
  await keep(1500);
  await scroll(420);
  await keep(1500);
  await scrollTo(page.locator('#sec-conclusions'), 40, 7);
  await keep(3000);
  writeFileSync(join(out, 'frames.json'), JSON.stringify({ ...SIZE, lang, frames }, null, 1));
  console.log(`${frames.length} frames, ${Math.round(frames.reduce((s, f) => s + f.ms, 0) / 1000)} s`);
}
