import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { createCaseWithSignature, deleteCase, deleteExpiredCases } from '../src/cases.js';
import { publicUrl } from '../src/connectors/sandbox-url.js';
import { makeApp } from './harness.js';

/** The register of cases: numbering, deletion, retention. Needs the local Postgres; every test uses its own cases (and a year of its own). */
const { prisma, pipeline, scheduler, api } = makeApp();
const caseIds: string[] = [];
const identifiers = [{ type: 'NICK' as const, value: 'jtestowy', normalized: 'jtestowy' }];
const draft = (title: string, retentionDays: number | null = null) => ({ title, createdBy: 'test', retentionDays, basis: null, identifiers });

afterAll(async () => {
  await prisma.case.deleteMany({ where: { id: { in: caseIds } } });
  await prisma.auditLog.deleteMany({ where: { caseId: { in: caseIds } } });
  await prisma.setting.deleteMany({ where: { key: { in: ['signature.2098', 'signature.2099'] } } });
  await prisma.$disconnect();
});

const make = async (title: string, now?: Date, retentionDays: number | null = null) => {
  const c = await createCaseWithSignature(prisma, draft(title, retentionDays), now);
  caseIds.push(c.id);
  return c;
};

describe('file references', () => {
  it('the numbering goes on after 9999 (read as a number, not as text)', async () => {
    const now = new Date('2099-06-01T10:00:00Z');
    for (const n of ['9998', '9999', '10000']) {
      const c = await prisma.case.create({ data: { title: `Test: ${n}`, createdBy: 'test', signature: `KR/2099/${n}` } });
      caseIds.push(c.id);
    }
    expect((await make('Test: next', now)).signature).toBe('KR/2099/10001');
    expect((await make('Test: one more', now)).signature).toBe('KR/2099/10002');
  });

  it('the number of a deleted case is not given out again', async () => {
    const now = new Date('2098-06-01T10:00:00Z');
    const first = await make('Test: first', now);
    const second = await make('Test: second', now);
    expect([first.signature, second.signature]).toEqual(['KR/2098/0001', 'KR/2098/0002']);
    expect(await deleteCase(prisma, second.id)).toBe(true);
    expect((await make('Test: third', now)).signature).toBe('KR/2098/0003');
  });
});

describe('deleting a case', () => {
  it('takes everything collected for the case with it, leaves other cases alone and keeps the request log', async () => {
    const kept = await make('Test: kept');
    const gone = await make('Test: gone');
    const options = { connectors: ['sandbox'], chain: 'fixture' as const, asOf: new Date('2026-11-21T12:00:00Z') };
    const other = await pipeline.run(kept.id, options);
    await pipeline.run(gone.id, options);
    const second = await pipeline.run(gone.id, options); // a second run, so that there is a comparison as well
    await api.reportJson(second.run.id);
    await prisma.auditLog.create({ data: { caseId: gone.id, connectorId: 'test', host: 'example.org', path: '/x', status: 200, durationMs: 1 } });

    expect(await api.removeCase(gone.id)).toEqual({ deleted: gone.id });

    const left = { where: { run: { caseId: gone.id } } };
    expect(await Promise.all([prisma.run.count({ where: { caseId: gone.id } }), prisma.identifier.count({ where: { caseId: gone.id } }), prisma.evidence.count(left), prisma.trace.count(left), prisma.link.count(left), prisma.chainSnapshot.count(left), prisma.report.count(left), prisma.runDiff.count({ where: { caseId: gone.id } }), prisma.notification.count({ where: { caseId: gone.id } })])).toEqual(Array(9).fill(0));
    expect(await prisma.auditLog.count({ where: { caseId: gone.id } })).toBeGreaterThan(0); // what the program did stays on record
    expect((await pipeline.results(other.run.id)).links).toEqual(other.links); // the same addresses, another case: untouched
    await expect(api.removeCase(gone.id)).rejects.toThrow(/not found/);
    await expect(api.getCase(gone.id)).rejects.toThrow(/not found/);
  });

  it('an address known only from the deleted case is deleted too', async () => {
    const c = await make('Test: address');
    const run = await prisma.run.create({ data: { caseId: c.id, status: 'DONE', rulesVersion: 'x', appVersion: 'x', paramsJson: {} } });
    const address = await prisma.address.create({ data: { chain: 'TEST', address: `only-here-${randomUUID()}`, category: 'UNHOSTED' } });
    await prisma.link.create({ data: { runId: run.id, identifierId: c.identifiers[0]!.id, addressId: address.id, score: 50, band: 'MEDIUM', breakdownJson: [] } });
    await deleteCase(prisma, c.id);
    expect(await prisma.address.findUnique({ where: { id: address.id } })).toBeNull();
  });
});

describe('retention', () => {
  it('a case with a retention time is deleted by the scheduler when the time is over; a case without one stays', async () => {
    const limited = await make('Test: 30 days', undefined, 30);
    const forever = await make('Test: no limit');
    const ids = [limited.id, forever.id];
    const days = (n: number) => new Date(limited.createdAt.getTime() + n * 86_400_000);
    expect(await deleteExpiredCases(prisma, days(29), ids)).toEqual([]);
    await scheduler.tick(days(30), ids);
    expect(await prisma.case.findMany({ where: { id: { in: ids } }, select: { id: true } })).toEqual([{ id: forever.id }]);
  });
});

describe('links to the synthetic pages', () => {
  afterEach(() => {
    delete process.env.SANDBOX_PUBLIC_URL;
  });

  it('in Docker the evidence gets the address the browser can open; the content is still fetched under the internal name', async () => {
    process.env.SANDBOX_PUBLIC_URL = 'http://localhost:8088/';
    expect(publicUrl('http://sandbox-web/forum/post/3181.html')).toBe('http://localhost:8088/forum/post/3181.html');
    expect(publicUrl('http://sandbox-web.example/x')).toBe('http://sandbox-web.example/x'); // another host that only starts the same
    expect(publicUrl('https://github.com/x')).toBe('https://github.com/x');
    expect(publicUrl(undefined)).toBeUndefined();

    const c = await make('Test: public links');
    const r = await pipeline.run(c.id, { connectors: ['sandbox', 'wayback'], chain: 'off', asOf: new Date('2026-11-21T12:00:00Z') });
    expect(r.evidence.length).toBeGreaterThan(3);
    for (const e of r.evidence) expect(e.url).toMatch(/^http:\/\/localhost:8088\//);
    const copies = r.evidence.filter((e) => e.connectorId === 'wayback');
    expect(copies.length).toBeGreaterThan(0); // the archive is still found by the internal address of the page
    for (const e of copies) expect((e.metaJson as { snapshotOf: string }).snapshotOf).toMatch(/^http:\/\/localhost:8088\//);
  });

  it('without the setting nothing changes', () => {
    expect(publicUrl('http://sandbox-web/index.html')).toBe('http://sandbox-web/index.html');
  });
});
