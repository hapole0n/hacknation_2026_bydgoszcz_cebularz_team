// Drives the running program with a real browser and saves what it shows: the frames of the demo film and the screenshots.
//
//   node tools/capture.mjs film    en build/film-en      one analysis from the form to the report
//   node tools/capture.mjs swap    en build/swap-en      two analyses, between them the address on the profile page is replaced
//   node tools/capture.mjs screens en docs/assets/screens
//
// The frames become a film with `python tools/make_assets.py demo en build/film-en`.
// Needs the program on WEB_URL (default http://localhost:5173), an empty database (so that the case number is KR/YYYY/0001) and Chrome.
// `node scripts/with-program.mjs node tools/capture.mjs ...` starts the program with an empty database for it.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const [what = 'film', lang = 'en', out = 'build/film'] = process.argv.slice(2);
const WEB = process.env.WEB_URL ?? 'http://localhost:5173';
const FILM = what !== 'screens';
const SIZE = FILM ? { width: 1104, height: 700 } : { width: 1280, height: 860 };
const PERSON = 'jtestowy, jan.testowy@example.org, @jtestowy_pl'; // the synthetic person of the demo case
const A1 = '0x8ae181fBc9E8Ce4f43cd993F03fDbD25070b3A47';
const say = (en, pl) => (lang === 'pl' ? pl : en);

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-proxy-server'] });
const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: FILM ? 2 : 1, locale: lang === 'pl' ? 'pl-PL' : 'en-GB', timezoneId: 'Europe/Warsaw' });
const page = await context.newPage();
const problems = [];
page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
page.on('pageerror', (e) => problems.push(e.message));
await page.goto(WEB);
await page.getByRole('button', { name: lang.toUpperCase(), exact: true }).first().click();
/** No blinking caret and no transitions; in the film the page is drawn a little smaller, so that a table fits into the picture. */
const dress = () => page.addStyleTag({ content: `*{caret-color:transparent!important;transition:none!important;animation:none!important}${FILM ? 'html{zoom:.88}' : ''}` });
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
  await film(what);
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

// ---- the films: a list of pictures, how long each stays, the part that is shown, the pointer and the line in the title ----
async function film(which) {
  const frames = [];
  const all = [0, 0, SIZE.width, SIZE.height];
  let pointer = [560, 520];
  let view = all;
  let step = '';
  const keep = async (ms) => {
    const file = `${String(frames.length).padStart(4, '0')}.jpg`;
    await page.screenshot({ path: join(out, file), type: 'jpeg', quality: 95 });
    frames.push({ file, ms, pointer: pointer.map(Math.round), step, view });
  };
  const ease = (t) => t * t * (3 - 2 * t);
  /** Moves the pointer in a few frames; the last one is where it will click. */
  const move = async (x, y, n = 4) => {
    const [x0, y0] = pointer;
    for (let i = 1; i <= n; i++) {
      pointer = [x0 + (x - x0) * ease(i / n), y0 + (y - y0) * ease(i / n)];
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
  /** Shows a part of the page larger: zoom 1 is the whole page, (x, y) the middle of the part. The page itself stays as it is. */
  const look = async (zoom = 1, x = SIZE.width / 2, y = SIZE.height / 2, n = 4) => {
    const [w, h] = [SIZE.width / zoom, SIZE.height / zoom];
    const to = [Math.min(Math.max(x - w / 2, 0), SIZE.width - w), Math.min(Math.max(y - h / 2, 0), SIZE.height - h), w, h];
    const from = view;
    for (let i = 1; i <= n; i++) {
      view = from.map((v, k) => v + (to[k] - v) * ease(i / n));
      frames.push({ ...frames.at(-1), ms: 70, view });
    }
  };
  const lookAt = async (locator, zoom) => {
    const b = await locator.boundingBox();
    await look(zoom, b.x + b.width / 2, b.y + b.height / 2);
  };
  const scroll = async (dy, n = 6) => {
    const from = await page.evaluate(() => scrollY);
    for (let i = 1; i <= n; i++) {
      await page.evaluate((y) => scrollTo(0, y), Math.round(from + dy * ease(i / n)));
      await keep(80);
    }
  };
  const scrollTo = async (locator, top = 90, n = 6) => {
    const b = await locator.boundingBox();
    await scroll(Math.round(b.y - top), n);
  };
  const tools = { keep, move, moveTo, click, look, lookAt, scroll, scrollTo, say: (en, pl) => void (step = say(en, pl)) };
  await (which === 'swap' ? swap(tools) : analysis(tools));
  writeFileSync(join(out, 'frames.json'), JSON.stringify({ ...SIZE, lang, frames }, null, 1));
  console.log(`${frames.length} frames, ${Math.round(frames.reduce((s, f) => s + f.ms, 0) / 1000)} s`);
}

/** One analysis, from the form to the report. */
async function analysis({ keep, moveTo, click, look, lookAt, scroll, scrollTo, say: tell }) {
  tell('1 of 6: what is known about the person', '1 z 6: co wiadomo o osobie');
  await keep(600);
  await click(page.locator('#q'), 0.8, 0.75);
  await look(1.45, 330, 430);
  for (let i = 5; i < PERSON.length + 5; i += 5) {
    await page.locator('#q').fill(PERSON.slice(0, i));
    await settle(60);
    await keep(110);
  }
  await keep(1500);
  await look();
  await moveTo(page.getByRole('button', { name: say('Start the analysis (Enter)', 'Rozpocznij analizę (Enter)') }));
  await analyse(() => settle(120).then(() => keep(600)));

  tell('2 of 6: 13 pages, 10 addresses, 3 of them at 95 or more', '2 z 6: 13 stron, 10 adresów, 3 z oceną od 95');
  await keep(1800);
  await scrollTo(page.locator('#adresy'), 60);
  await look(1.4, 380, 300);
  await keep(2200);

  tell('3 of 6: every point of the score has a reason and evidence', '3 z 6: każdy punkt oceny ma uzasadnienie i dowód');
  await look(1.6, 1104, 260);
  await keep(3000);
  await look();
  await click(page.locator('button', { hasText: say('Reasoning', 'Uzasadnienie') }).nth(4));
  await look(1.6, 1104, 260);
  await keep(3000);
  await look();

  tell('4 of 6: person, addresses, pages and money in one graph', '4 z 6: osoba, adresy, strony i pieniądze na jednym grafie');
  await page.keyboard.press('F6');
  const graph = page.locator('[data-testid="graph-canvas"]');
  await graph.waitFor();
  await page.evaluate(() => scrollTo(0, 0));
  await settle(400);
  await scrollTo(graph, 14, 5);
  await keep(1800);
  await click(graph.locator('g[role=button]', { hasText: 'TEonzwFM' }));
  await look(1.4, 620, 330);
  await keep(2600);
  await look();

  tell('5 of 6: transfers in PLN at the NBP rate of the business day before', '5 z 6: przelewy w PLN po kursie NBP z poprzedniego dnia roboczego');
  const card = page.getByRole('button', { name: say('Show the address card', 'Pokaż kartę adresu') });
  await scrollTo(card, 420, 5);
  await click(card);
  await page.locator('#progi').waitFor();
  await page.evaluate(() => scrollTo(0, 0));
  await settle(400);
  await keep(900);
  await look(1.35, 552, 330);
  await keep(2200);
  await look();
  await scroll(430);
  await look(1.45, 360, 330);
  await keep(2400);
  await look();

  tell('6 of 6: report with facts, calculations and conclusions apart', '6 z 6: raport, osobno fakty, obliczenia i wnioski');
  await page.goto(`${new URL(page.url()).origin}${new URL(page.url()).pathname.replace(/\/address\/.*/, '/report')}`);
  await page.locator('article').waitFor();
  await dress();
  await settle(700);
  await keep(1500);
  await scrollTo(page.locator('#sec-conclusions'), 40, 6);
  await lookAt(page.locator('#sec-conclusions'), 1.35);
  await keep(3200);
}

/** The program repeats an analysis and finds that the address on the profile page is another one. */
async function swap({ keep, move, click, look, scrollTo, say: tell }) {
  const demo = await (await page.request.post(`${WEB}/api/demo/case`)).json();
  const again = page.getByRole('button', { name: say('Run now', 'Uruchom teraz') }).first();
  await open(`/cases/${demo.id}`, page.locator('#c-demo'));
  await dress();
  await settle();
  tell('1 of 3: the first analysis of the case', '1 z 3: pierwsza analiza sprawy');
  await keep(900);
  await click(again);
  await page.waitForURL(/\/runs\//);
  await page.locator('#dlaczego').waitFor();
  await settle(400);
  await keep(1500);

  tell('2 of 3: the owner of the page puts another address on it', '2 z 3: właściciel strony wstawia na nią inny adres');
  await open(`/cases/${demo.id}`, page.locator('#c-demo'));
  await dress();
  await settle();
  await keep(500);
  await scrollTo(page.locator('#c-demo'), 260, 5);
  await click(page.getByRole('button', { name: say('Demo: simulate change', 'Demo: symuluj zmianę') }));
  await keep(500);
  await look(1.5, 1104, 330);
  await keep(2200);
  await look();

  tell('3 of 3: the next analysis reports what is different', '3 z 3: następna analiza mówi, co się zmieniło');
  await page.evaluate(() => scrollTo(0, 0));
  await click(again);
  await page.waitForURL(/\/runs\//);
  await page.locator('#dlaczego').waitFor();
  await settle(400);
  await keep(900);
  await move(1080, 560, 3);
  await scrollTo(page.locator('#zmiany'), 40, 6);
  await keep(700);
  await look(1.5, 420, 260);
  await keep(4200);
  await look();
}
