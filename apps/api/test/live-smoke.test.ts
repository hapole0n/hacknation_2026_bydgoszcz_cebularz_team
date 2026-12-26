import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { BtcMempoolAdapter } from '../src/chains/btc-mempool.adapter.js';
import { EvmEtherscanAdapter } from '../src/chains/evm-etherscan.adapter.js';
import { NbpService } from '../src/chains/nbp.service.js';
import { EnsConnector } from '../src/connectors/ens.connector.js';
import { WaybackConnector } from '../src/connectors/wayback.connector.js';
import { EgressClient, EgressConfig } from '../src/egress/egress.client.js';
import { LabelService } from '../src/labels/label.service.js';
import { PrismaService } from '../src/prisma.service.js';

/**
 * Live smoke tests: the only tests that reach the internet, and only when asked for with `pnpm test:live`.
 * Everything goes through the real EgressClient (allowlist, rate limits, audit log). Only public institutional or
 * historical subjects are queried, no private person, and nothing of the answers is stored.
 */
const LIVE = process.env.LIVE_SMOKE === '1';
const GENESIS = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'; // the address of the first Bitcoin block
const UNISWAP_V2_ROUTER = '0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D';
const BINANCE_14 = '0x28C6c06298d514Db089934071355E5743bf21d60';

function setup() {
  const prisma = new PrismaService();
  const marker = `live-smoke-${randomUUID()}`;
  const egress = new EgressClient(prisma, new EgressConfig()); // real fetch, real allowlist, real rate limits
  const audit = () => prisma.auditLog.findMany({ where: { caseId: marker } });
  const cleanUp = async () => {
    await prisma.auditLog.deleteMany({ where: { caseId: marker } });
    await prisma.$disconnect();
  };
  return { egress, ctx: { caseId: marker }, audit, cleanUp };
}

/** Public APIs answer 5xx or 429 now and then: three attempts, each of them in the audit log. */
async function patiently<T>(ask: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await ask();
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
}

describe.skipIf(!LIVE)('live smoke, no key needed', () => {
  const { egress, ctx, audit, cleanUp } = setup();
  afterAll(cleanUp);

  it('NBP: the EUR/PLN rate used for 5 November 2026 is the one of 4 November', async () => {
    const fx = await patiently(() => new NbpService(egress).fxFor(['2026-11-05T10:00:00Z'], ctx));
    expect(fx.get('2026-11-05T10:00:00Z')).toMatchObject({ eurDate: '2026-11-04', eurPln: 4.4014 });
  }, 40_000);

  it('mempool.space: the history of the genesis address has the shape the Bitcoin adapter expects', async () => {
    const h = await patiently(() => new BtcMempoolAdapter(egress).history('BTC', GENESIS, ctx));
    expect(h.transfers.length).toBeGreaterThan(0);
    expect(h.truncated).toBe(true); // more than two pages of transactions
    for (const t of h.transfers) {
      expect(t.asset).toBe('BTC');
      expect(t.amount).toBeGreaterThanOrEqual(0);
      expect(t.time).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
      expect([t.from, t.to]).toContain(GENESIS);
    }
  }, 60_000);

  it('ENS over a public node: ens.eth resolves to an address', async () => {
    const [found] = await patiently(() => new EnsConnector(egress).search({ identifiers: [{ type: 'NICK', value: 'ens.eth', normalized: 'ens.eth' }], ...ctx }));
    expect(found?.text).toMatch(/^ENS: ens\.eth\nAdres: 0x[0-9a-fA-F]{40}/);
  }, 60_000);

  it('Wayback Machine: earlier copies of example.com, each with its date', async ({ skip }) => {
    const ask = () => new WaybackConnector(egress).archive([{ url: 'https://example.com/', platform: 'example.com', origin: 'PUBLIC' }], { identifiers: [], ...ctx });
    const copies = await ask().catch((e) => {
      if (e.note?.params?.status === 429) return skip('the archive refuses downloads from this network (HTTP 429)'); // and the connector says so
      throw e;
    });
    expect(copies.length).toBeGreaterThan(0);
    for (const c of copies) expect(c).toMatchObject({ snapshotOf: 'https://example.com/', publishedAt: expect.stringMatching(/^\d{4}-\d\d-\d\d/), text: expect.stringContaining('Example') });
  }, 120_000);

  it('every request is in the audit log, only to hosts of the allowlist', async () => {
    const hosts = new Set((await audit()).filter((r) => r.status > 0).map((r) => r.host));
    for (const host of ['api.nbp.pl', 'mempool.space', 'ethereum-rpc.publicnode.com', 'web.archive.org']) expect(hosts).toContain(host);
    expect((await audit()).filter((r) => r.status === 0 && r.host !== 'localhost' && r.host !== 'sandbox-web')).toEqual([]); // nothing blocked
  });
});

describe.skipIf(!LIVE || !process.env.ETHERSCAN_API_KEY)('live smoke with ETHERSCAN_API_KEY', () => {
  const { egress, ctx, audit, cleanUp } = setup();
  const etherscan = new EvmEtherscanAdapter(egress);
  afterAll(cleanUp);

  it('bytecode: the Uniswap V2 router is a contract, the Binance 14 hot wallet is not', async () => {
    const router = await etherscan.history('ETH', UNISWAP_V2_ROUTER, ctx);
    const hot = await etherscan.history('ETH', BINANCE_14, ctx);
    expect(router.isContract).toBe(true);
    expect(hot.isContract).toBe(false);
    expect(router.transfers.length).toBeGreaterThan(0); // a busy router: history is not empty
  }, 60_000);

  it('label: Binance 14 is an exchange, the Uniswap router a DEX contract', () => {
    const labels = new LabelService();
    expect(labels.lookup('ETH', BINANCE_14)).toMatchObject({ category: 'CEX_CUSTODIAL', name: 'Binance 14 (hot wallet)' });
    expect(labels.lookup('ETH', UNISWAP_V2_ROUTER)).toMatchObject({ category: 'DEX', isContract: true });
  });

  it('the audit log has the path without the key', async () => {
    const rows = await audit();
    expect(rows.length).toBeGreaterThanOrEqual(6); // 2 × (txlist, tokentx, eth_getCode)
    expect(rows.every((r) => r.host === 'api.etherscan.io' && r.status === 200 && r.path === '/v2/api' && r.connectorId === 'etherscan')).toBe(true);
    expect(JSON.stringify(rows)).not.toContain(process.env.ETHERSCAN_API_KEY!);
  });
});
