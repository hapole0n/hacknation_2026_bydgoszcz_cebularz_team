// The synthetic pages (fixtures/sandbox-web) and the recorded NBP rates on one local port. It replaces the nginx container where there is no Docker.
//
//   node scripts/serve-fixtures.mjs [port]     default 8088, the port that .env.example names
//
//   http://localhost:8088/...        the pages, as nginx serves them in docker-compose.yml
//   http://localhost:8088/nbp/...    the rates of fixtures/recorded/nbp.json in the form of api.nbp.pl (NBP_API_BASE=http://localhost:8088/nbp)
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PAGES = fileURLToPath(new URL('../fixtures/sandbox-web', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml' };
const NBP = /^\/nbp\/exchangerates\/rates\/a\/(usd|eur)\/(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})\/?$/;

/** Starts the server, `port` 0 takes a free one. Returns the server, its port is `server.address().port`. */
export async function serveFixtures(port = 0) {
  const nbp = JSON.parse(await readFile(new URL('../fixtures/recorded/nbp.json', import.meta.url), 'utf8'));
  const server = createServer(async (req, res) => {
    const send = (status, type, body) => res.writeHead(status, { 'content-type': type }).end(body);
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const asked = NBP.exec(path);
      if (asked) {
        const [, code, from, to] = asked;
        const rates = Object.entries(nbp[code]).filter(([day]) => day >= from && day <= to).map(([effectiveDate, mid]) => ({ effectiveDate, mid }));
        return rates.length > 0 ? send(200, TYPES['.json'], JSON.stringify({ table: 'A', code: code.toUpperCase(), rates })) : send(404, 'text/plain', 'no data');
      }
      const file = normalize(join(PAGES, path.endsWith('/') ? `${path}index.html` : path));
      if (!file.startsWith(PAGES + sep)) return send(404, 'text/plain', 'not found');
      return send(200, TYPES[extname(file)] ?? 'text/plain; charset=utf-8', await readFile(file));
    } catch {
      return send(404, 'text/plain', 'not found');
    }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve));
  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const server = await serveFixtures(Number(process.argv[2] ?? 8088));
  console.log(`synthetic pages on http://localhost:${server.address().port}`);
}
