// Starts the built program on free ports with a database of its own, runs one command and cleans up after it.
//
//   node scripts/with-program.mjs node --test e2e/demo.test.mjs
//   node scripts/with-program.mjs node tools/capture.mjs film en build/film-en
//
// Needs `pnpm build` and a PostgreSQL (DATABASE_URL, default as in docker-compose.yml). The command gets WEB_URL and API_URL.
// The rates come from fixtures/recorded/nbp.json. With NBP=live the program asks api.nbp.pl.
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { serveFixtures } from './serve-fixtures.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
try {
  process.loadEnvFile(`${root}/.env`);
} catch {
  /* no .env: the defaults of docker-compose.yml */
}
const base = process.env.DATABASE_URL ?? 'postgresql://olcys:olcys@localhost:5432/olcys';
const name = `kropka_tmp_${process.pid}`;
const own = new URL(base);
own.pathname = `/${name}`;

const [command, ...args] = process.argv.slice(2);
if (!command) throw new Error('usage: node scripts/with-program.mjs COMMAND [ARGUMENTS]');

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer().once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
const sql = async (text) => {
  const client = new pg.Client({ connectionString: base });
  await client.connect();
  await client.query(text).finally(() => client.end());
};
const started = [];
function start(cmd, argv, options = {}) {
  const child = spawn(cmd, argv, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], ...options });
  started.push(child);
  return child;
}
const finished = (child) => new Promise((resolve, reject) => child.once('error', reject).once('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0))));
async function answers(url, child) {
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error(`${url}: the server stopped with code ${child.exitCode}`);
    if (await fetch(url).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`${url} does not answer`);
}

let code = 1;
const pages = await serveFixtures();
const sandbox = `http://localhost:${pages.address().port}`;
try {
  await sql(`CREATE DATABASE ${name}`);
  const [apiPort, webPort] = [await freePort(), await freePort()];
  const env = { ...process.env, DATABASE_URL: own.href, API_PORT: String(apiPort), SANDBOX_BASE_URL: sandbox, SANDBOX_PUBLIC_URL: '' };
  if (process.env.NBP !== 'live') env.NBP_API_BASE = `${sandbox}/nbp`;
  if ((await finished(start('pnpm', ['--filter', 'api', 'exec', 'prisma', 'migrate', 'deploy'], { env }))) !== 0) throw new Error('the migrations failed');
  const api = start('node', ['apps/api/dist/main.js'], { env });
  await answers(`http://localhost:${apiPort}/api/health`, api);
  const web = start('node', ['node_modules/vite/bin/vite.js', 'preview', '--port', String(webPort), '--strictPort'], { env, cwd: `${root}/apps/web` });
  await answers(`http://localhost:${webPort}/api/health`, web);
  const urls = { WEB_URL: `http://localhost:${webPort}`, API_URL: `http://localhost:${apiPort}/api` };
  code = await finished(start(command, args, { stdio: 'inherit', env: { ...process.env, ...urls } }));
} finally {
  for (const child of started) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    const gone = finished(child);
    child.kill('SIGTERM');
    await gone;
  }
  pages.close();
  await sql(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`).catch((e) => console.error(e.message));
}
process.exitCode = code;
