import { labelKey, type Chain, type IdentifierType } from '@kropka/core';
import { PrismaService } from './prisma.service.js';

export interface NewCase {
  title: string;
  createdBy: string;
  retentionDays: number | null;
  /** "Numer postępowania / podstawa" typed in by the analyst. */
  basis: string | null;
  identifiers: { type: IdentifierType; value: string; normalized: string }[];
}

/** The year of the file reference is the year in Warsaw, whatever the server's zone is. */
export const warsawYear = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric' }).format(at);

/**
 * Creates a case with the next file reference of its year ("KR/2026/0031": running number within the year, never reused).
 * The number is read and the case inserted under one advisory lock, so cases created at the same moment get different numbers;
 * the unique index on `signature` is the safety net. The last number of the year is also kept as a setting: a deleted case does not free it.
 */
export async function createCaseWithSignature(prisma: PrismaService, data: NewCase, now = new Date()) {
  const year = warsawYear(now);
  const { identifiers, ...rest } = data;
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('case-signature'))`;
    // compared as numbers: in text order "KR/2026/9999" comes after "KR/2026/10000", and the register would stop at ten thousand cases a year
    const [last] = await tx.$queryRaw<{ n: number | null }[]>`SELECT max(split_part(signature, '/', 3)::int) AS n FROM "Case" WHERE signature LIKE ${`KR/${year}/%`}`;
    const key = `signature.${year}`;
    const used = await tx.setting.findUnique({ where: { key } });
    const n = Math.max(last?.n ?? 0, Number(used?.value ?? 0)) + 1;
    await tx.setting.upsert({ where: { key }, create: { key, value: n }, update: { value: n } });
    return tx.case.create({ data: { ...rest, signature: `KR/${year}/${String(n).padStart(4, '0')}`, identifiers: { create: identifiers } }, include: { identifiers: true } });
  });
}

/**
 * Deletes a case with everything collected for it (identifiers, runs, evidence, traces, links, snapshots, reports, notifications: cascade) and
 * the addresses that no other case refers to. The request log stays: it records what the program did, and has no foreign keys for that reason.
 * Returns false when there is no such case.
 */
export async function deleteCase(prisma: PrismaService, id: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const own = { some: { run: { caseId: id } } };
    const addresses = await tx.address.findMany({ where: { OR: [{ links: own }, { snapshots: own }] }, select: { id: true, chain: true, address: true } });
    const { count } = await tx.case.deleteMany({ where: { id } });
    if (count === 0) return false;
    // the same order as in a run (sorted keys), so that a deletion and a run cannot deadlock on the shared rows
    const keyOf = (a: (typeof addresses)[number]) => labelKey(a.chain as Chain, a.address);
    for (const a of addresses.sort((x, y) => (keyOf(x) < keyOf(y) ? -1 : 1))) await tx.address.deleteMany({ where: { id: a.id, links: { none: {} }, snapshots: { none: {} } } });
    return true;
  });
}

const DAY_MS = 86_400_000;

/** Deletes the cases whose retention time is over (`retentionDays` counted from the creation of the case). Returns their file references. */
export async function deleteExpiredCases(prisma: PrismaService, now = new Date(), only?: string[]): Promise<string[]> {
  const limited = await prisma.case.findMany({ where: { retentionDays: { not: null }, ...(only ? { id: { in: only } } : {}) }, select: { id: true, signature: true, createdAt: true, retentionDays: true } });
  const gone: string[] = [];
  for (const c of limited) if (c.createdAt.getTime() + c.retentionDays! * DAY_MS <= now.getTime() && (await deleteCase(prisma, c.id))) gone.push(c.signature);
  return gone;
}

export interface RunResultSummary {
  /** Addresses assigned to a person, by the band of their best link. */
  bands: { VERY_HIGH: number; PROBABLE: number; MEDIUM: number; LOW: number };
  /** Addresses whose every link is an exclusion (an exchange, a contract, a service). */
  excluded: number;
  /** Addresses with a fiat cash-out signal. */
  cashOut: number;
  /** Address case (no links): the accounts that published the examined address. */
  accounts: number;
}

/** The one-line result of a run for the case register: counted per address (not per identifier), best link wins. */
export function summarizeRun(links: { addressId: string; band: string; score: number; excludedReason: string | null }[], indicators: unknown[], identities: { relation?: string }[] = []): RunResultSummary {
  const best = new Map<string, { band: string; score: number; excluded: boolean }>();
  for (const l of links) {
    const prev = best.get(l.addressId);
    const excluded = !!l.excludedReason;
    if (!prev || (prev.excluded && !excluded) || (prev.excluded === excluded && l.score > prev.score)) best.set(l.addressId, { band: l.band, score: l.score, excluded });
  }
  const out: RunResultSummary = { bands: { VERY_HIGH: 0, PROBABLE: 0, MEDIUM: 0, LOW: 0 }, excluded: 0, cashOut: indicators.filter((i) => (i as { cashOut?: { detected?: boolean } }).cashOut?.detected).length, accounts: identities.filter((i) => i.relation === 'PUBLISHER').length };
  for (const b of best.values()) {
    if (b.excluded || b.band === 'EXCLUDED') out.excluded++;
    else if (b.band in out.bands) out.bands[b.band as keyof RunResultSummary['bands']]++;
  }
  return out;
}
