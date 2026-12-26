import { readFileSync } from 'node:fs';
import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Post, Put, Query, StreamableFile } from '@nestjs/common';
import { IDENTIFIER_TYPES, normalizeIdentifier, type IdentifierType } from '@kropka/core';
import { ChainRegistry, isChainMode } from './chains/chain.registry.js';
import { ConnectorRegistry } from './connectors/connector.registry.js';
import { SandboxWorld, isSandboxVersion } from './connectors/sandbox-world.js';
import { createCaseWithSignature, deleteCase, summarizeRun } from './cases.js';
import { repoPath } from './paths.js';
import { PipelineService } from './pipeline/pipeline.service.js';
import { PrismaService } from './prisma.service.js';
import { ReportService, type ReportFile } from './report/report.service.js';
import { SCHEDULE_MINUTES, SchedulerService, isScheduleMinutes } from './schedule/scheduler.service.js';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, field: string, max: number): string => {
  if (typeof v !== 'string' || v.trim() === '' || v.length > max) throw new BadRequestException(`${field}: expected a non-empty string of at most ${max} characters`);
  return v.trim();
};

/** Validates POST /api/cases at the trust boundary and normalises the identifiers. */
export function parseCaseBody(body: unknown) {
  if (!isObj(body)) throw new BadRequestException('expected a JSON object');
  if (!Array.isArray(body.identifiers) || body.identifiers.length === 0 || body.identifiers.length > 50) {
    throw new BadRequestException('identifiers: expected 1 to 50 items');
  }
  const seen = new Set<string>();
  const identifiers = body.identifiers.flatMap((raw: unknown, i: number) => {
    if (!isObj(raw) || !(IDENTIFIER_TYPES as readonly unknown[]).includes(raw.type)) {
      throw new BadRequestException(`identifiers[${i}].type: one of ${IDENTIFIER_TYPES.join(', ')}`);
    }
    const type = raw.type as IdentifierType;
    const value = text(raw.value, `identifiers[${i}].value`, 300);
    let normalized: string;
    try {
      normalized = normalizeIdentifier(type, value);
    } catch (e) {
      throw new BadRequestException(`identifiers[${i}]: ${(e as Error).message}`);
    }
    return seen.has(`${type}:${normalized}`) ? [] : (seen.add(`${type}:${normalized}`), [{ type, value, normalized }]);
  });
  const retentionDays = body.retentionDays;
  if (retentionDays !== undefined && !(Number.isInteger(retentionDays) && (retentionDays as number) > 0)) {
    throw new BadRequestException('retentionDays: expected a positive integer');
  }
  return {
    title: text(body.title, 'title', 200),
    createdBy: body.createdBy === undefined ? 'analyst' : text(body.createdBy, 'createdBy', 100),
    retentionDays: (retentionDays as number | undefined) ?? null,
    basis: body.basis === undefined || body.basis === null || String(body.basis).trim() === '' ? null : text(body.basis, 'basis', 200),
    identifiers,
  };
}

/** Validates POST /api/links/:id/decision: the analyst's call on a computed link (kept apart from the score). */
export function parseDecisionBody(body: unknown) {
  if (!isObj(body)) throw new BadRequestException('expected a JSON object');
  const { decision } = body;
  if (decision !== null && decision !== 'CONFIRMED' && decision !== 'REJECTED') throw new BadRequestException('decision: expected "CONFIRMED", "REJECTED" or null (to withdraw)');
  if (decision === null) return { analystDecision: null, analystNote: null, analystName: null, decidedAt: null };
  const note = body.note === undefined || body.note === '' ? null : text(body.note, 'note', 1000);
  return { analystDecision: decision as 'CONFIRMED' | 'REJECTED', analystNote: note, analystName: text(body.analyst, 'analyst', 100), decidedAt: new Date() };
}

/** Validates PUT /api/cases/:id/schedule: `{ everyMinutes: 15 | 60 | 1440 | null }` (null = monitoring off). */
export function parseScheduleBody(body: unknown): number | null {
  if (!isObj(body) || (body.everyMinutes !== null && !isScheduleMinutes(body.everyMinutes))) {
    throw new BadRequestException(`everyMinutes: one of ${SCHEDULE_MINUTES.join(', ')} or null (off)`);
  }
  return body.everyMinutes as number | null;
}

@Controller()
export class ApiController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pipeline: PipelineService,
    private readonly registry: ConnectorRegistry,
    private readonly chains: ChainRegistry,
    private readonly reports: ReportService,
    private readonly scheduler: SchedulerService,
    private readonly world: SandboxWorld,
  ) {}

  /** Sources, their policies (terms of service, method, rate limit) and which identifiers they look up (`missingKeys`: the .env key a type still needs), shown to the analyst. */
  @Get('connectors')
  connectors() {
    return this.registry.list().map((c) => ({
      id: c.id,
      kind: c.kind,
      version: c.version,
      policy: c.policy,
      identifiers: c.identifiers,
      conditions: c.conditions ?? {},
      missingKeys: Object.fromEntries(c.identifiers.flatMap((t) => (c.missingKey?.(t) ? [[t, c.missingKey(t)]] : []))),
    }));
  }

  /** On-chain data sources and whether each is ready (live ones need an API key in .env). */
  @Get('chain-adapters')
  chainAdapters() {
    return this.chains.list();
  }

  @Post('cases')
  createCase(@Body() body: unknown) {
    return createCaseWithSignature(this.prisma, parseCaseBody(body));
  }

  /** The register of cases; each carries the one-line `result` of its latest finished run (counted per address). */
  @Get('cases')
  async listCases() {
    const cases = await this.prisma.case.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        identifiers: { select: { type: true, value: true } },
        _count: { select: { runs: true } },
        runs: { orderBy: { startedAt: 'desc' }, take: 1, select: { id: true, status: true, startedAt: true } },
      },
    });
    const runIds = cases.flatMap((c) => c.runs.filter((r) => r.status === 'DONE').map((r) => r.id));
    const [links, snapshots] = await Promise.all([
      this.prisma.link.findMany({ where: { runId: { in: runIds } }, select: { runId: true, addressId: true, band: true, score: true, excludedReason: true } }),
      this.prisma.chainSnapshot.findMany({ where: { runId: { in: runIds } }, select: { runId: true, indicatorsJson: true } }),
    ]);
    // only a run without links can be an address case: its accounts are in the summary, which is too big to load for every case
    const linkless = runIds.filter((id) => !links.some((l) => l.runId === id));
    const summaries = new Map((await this.prisma.run.findMany({ where: { id: { in: linkless } }, select: { id: true, summaryJson: true } })).map((r) => [r.id, r.summaryJson as { identities?: { relation?: string }[] } | null]));
    return cases.map((c) => {
      const run = c.runs[0];
      const result = run?.status === 'DONE' ? summarizeRun(links.filter((l) => l.runId === run.id), snapshots.filter((s) => s.runId === run.id).map((s) => s.indicatorsJson), summaries.get(run.id)?.identities) : null;
      return { ...c, result };
    });
  }

  /** "Załaduj sprawę demonstracyjną": creates (once) the synthetic demo case, variant "identifiers" (default) or "address". */
  @Post('demo/case')
  async demoCase(@Query('variant') variant?: string) {
    const demo = JSON.parse(readFileSync(repoPath('fixtures/demo-case.json'), 'utf8'));
    if (variant !== undefined && variant !== 'identifiers' && variant !== 'address') throw new BadRequestException('variant: "identifiers" or "address"');
    const def = demo[variant ?? 'identifiers'];
    const existing = await this.prisma.case.findFirst({ where: { title: def.title, createdBy: 'demo' }, include: { identifiers: true } });
    if (existing) return existing;
    return createCaseWithSignature(this.prisma, parseCaseBody({ ...def, createdBy: 'demo' }));
  }

  /** Monitoring: re-run the case every 15 min / hour / day, or switch it off. Survives a restart (stored in the database). */
  @Put('cases/:id/schedule')
  setSchedule(@Param('id') id: string, @Body() body: unknown) {
    return this.scheduler.setSchedule(id, parseScheduleBody(body));
  }

  /** State of the synthetic mini-internet: version 2 = the demo change has happened (the persona's site shows a new address). */
  @Get('demo/state')
  async demoState() {
    return { sandboxVersion: await this.world.get() };
  }

  /** "Demo: symuluj zmianę": `{ version: 2 }` (default) makes the page change; `{ version: 1 }` undoes it. Affects only the sandbox. */
  @Post('demo/change')
  async demoChange(@Body() body: unknown) {
    const version = isObj(body) && body.version !== undefined ? body.version : 2;
    if (!isSandboxVersion(version)) throw new BadRequestException('version: 1 (original) or 2 (changed)');
    return { sandboxVersion: await this.world.set(version) };
  }

  /** The analyst confirms / rejects a computed link (name + time stored); the computed score is never touched. */
  @Post('links/:id/decision')
  async decide(@Param('id') id: string, @Body() body: unknown) {
    const data = parseDecisionBody(body);
    const link = await this.prisma.link.findUnique({ where: { id }, select: { id: true } });
    if (!link) throw new NotFoundException(`link ${id} not found`);
    return this.prisma.link.update({ where: { id }, data, select: { id: true, analystDecision: true, analystNote: true, analystName: true, decidedAt: true } });
  }

  /** The case with its run history; each run carries the counts of its comparison with the run before it (null for the first). */
  @Get('cases/:id')
  async getCase(@Param('id') id: string) {
    const kase = await this.prisma.case.findUnique({
      where: { id },
      include: {
        identifiers: true,
        runs: { orderBy: { startedAt: 'desc' }, select: { id: true, status: true, trigger: true, startedAt: true, finishedAt: true, rulesVersion: true, diffsTo: { select: { diffJson: true } } } },
      },
    });
    if (!kase) throw new NotFoundException(`case ${id} not found`);
    return { ...kase, runs: kase.runs.map(({ diffsTo, ...r }) => ({ ...r, changes: (diffsTo[0]?.diffJson as { counts?: unknown } | undefined)?.counts ?? null })) };
  }

  /** Deletes the case with all its analyses, evidence and reports. Cannot be undone; the request log keeps its rows. */
  @Delete('cases/:id')
  async removeCase(@Param('id') id: string) {
    if (!(await deleteCase(this.prisma, id))) throw new NotFoundException(`case ${id} not found`);
    return { deleted: id };
  }

  /**
   * Runs the analysis synchronously and returns the results (fine at demo scale; cyclic runs: SchedulerService).
   * Body: { connectors?: string[], chain?: "fixture" | "live" | "off" }: live sources are opt-in, default is offline.
   */
  @Post('cases/:id/runs')
  startRun(@Param('id') id: string, @Body() body: unknown) {
    const b = isObj(body) ? body : {};
    if (b.connectors !== undefined && !(Array.isArray(b.connectors) && b.connectors.every((c) => typeof c === 'string'))) {
      throw new BadRequestException('connectors: expected a list of connector ids');
    }
    if (b.chain !== undefined && !isChainMode(b.chain)) throw new BadRequestException('chain: expected "fixture", "live" or "off"');
    return this.pipeline.run(id, { connectors: b.connectors as string[] | undefined, chain: b.chain });
  }

  @Get('runs/:id')
  getRun(@Param('id') id: string) {
    return this.pipeline.results(id);
  }

  /** "Zmiany od poprzedniego przebiegu": `{ diff }`, null for the first run of a case. */
  @Get('runs/:id/diff')
  runDiff(@Param('id') id: string) {
    return this.pipeline.diffOf(id);
  }

  /**
   * Log of every outbound request: time, case, source, host, path without query, status.
   * status 0 = blocked by the allowlist, -1 = network error. Newest first.
   */
  @Get('audit-log')
  async auditLog(@Query('limit') limit?: string, @Query('problems') problems?: string) {
    const take = Math.min(Math.max(Number.parseInt(limit ?? '', 10) || 200, 1), 1000);
    const where = problems === 'true' ? { status: { lte: 0 } } : undefined;
    const [rows, total, blocked, failed] = await Promise.all([
      this.prisma.auditLog.findMany({ where, orderBy: [{ at: 'desc' }, { id: 'asc' }], take }),
      this.prisma.auditLog.count(),
      this.prisma.auditLog.count({ where: { status: 0 } }),
      this.prisma.auditLog.count({ where: { status: { lt: 0 } } }),
    ]);
    const caseIds = [...new Set(rows.flatMap((r) => (r.caseId ? [r.caseId] : [])))];
    const cases = new Map((await this.prisma.case.findMany({ where: { id: { in: caseIds } }, select: { id: true, title: true, signature: true, basis: true } })).map((c) => [c.id, c]));
    return {
      total,
      blocked,
      failed,
      rows: rows.map((r) => {
        const c = r.caseId ? cases.get(r.caseId) : undefined;
        return { ...r, caseTitle: c?.title ?? null, caseSignature: c?.signature ?? null, caseBasis: c?.basis ?? null };
      }),
    };
  }

  /**
   * In-app notifications (the bell): newest first, with the unread count. Only inside the application: nothing is sent out.
   * `kind` + `params` are codes; the web puts the words in.
   */
  @Get('notifications')
  async notifications(@Query('limit') limit?: string) {
    const take = Math.min(Math.max(Number.parseInt(limit ?? '', 10) || 30, 1), 200);
    const [rows, unread] = await Promise.all([
      this.prisma.notification.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take }),
      this.prisma.notification.count({ where: { readAt: null } }),
    ]);
    const titles = new Map((await this.prisma.case.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.caseId))] } }, select: { id: true, title: true } })).map((c) => [c.id, c.title]));
    return { unread, items: rows.map(({ paramsJson, ...r }) => ({ ...r, params: paramsJson, caseTitle: titles.get(r.caseId) ?? null })) };
  }

  /** Marks notifications as read: the given ids, or all unread ones when `ids` is omitted. */
  @Post('notifications/read')
  async markRead(@Body() body: unknown) {
    const ids = isObj(body) ? body.ids : undefined;
    if (ids !== undefined && !(Array.isArray(ids) && ids.every((i) => typeof i === 'string'))) throw new BadRequestException('ids: expected a list of notification ids');
    const { count } = await this.prisma.notification.updateMany({ where: { readAt: null, ...(ids ? { id: { in: ids as string[] } } : {}) }, data: { readAt: new Date() } });
    return { updated: count };
  }

  /** The report document (what the HTML view shows) with its SHA-256. */
  @Get('runs/:id/report')
  report(@Param('id') id: string) {
    return this.reports.bundle(id);
  }

  @Get('runs/:id/report.pdf')
  async reportPdf(@Param('id') id: string) {
    return this.download(await this.reports.file(id, 'PDF'));
  }

  @Get('runs/:id/report.json')
  async reportJson(@Param('id') id: string) {
    return this.download(await this.reports.file(id, 'JSON'));
  }

  private download(f: ReportFile) {
    return new StreamableFile(f.content, { type: f.contentType, disposition: `attachment; filename="${f.fileName}"` });
  }
}
