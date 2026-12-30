/**
 * Story 72.5 test kit: an `AgentReadService` stand-in over the per-service
 * mocks the tool unit tests already build (`entityService.getEntity`,
 * `searchService.search`, …). Scope is ignored except for the ids listed in
 * `hidden`, which behave as out of scope — enough for each tool's own unit
 * test; the real SQL scope is covered against SQLite in
 * `tests/integration/mcp/agent-read-scope.integration.test.ts`.
 */
import { createAgentReadScope } from '../../../../src/types/kg/agentReadScope';
import { KgContactEmailResolver } from '../../../../src/services/kg/workflows/email-metadata/KgEmailMetadataAdapters';
import type { AgentReadService } from '../../../../src/services/kg/agentSurface/AgentReadService';

export interface LegacyAgentReadsOptions {
  /** Ids that read as out of scope. */
  hidden?: Iterable<string>;
  /** Company names that collide with a hidden Company (D3). */
  hiddenCompanies?: Iterable<string>;
  /** Contacts whose own company is hidden (D2 / D7). */
  hiddenEmployers?: Iterable<string>;
}

async function loadOne(m: any, id: string): Promise<any | null> {
  if (typeof m.entityService?.getEntity === 'function') {
    const res = await m.entityService.getEntity(id);
    if (res?.success && res.data) return res.data;
  }
  return null;
}

export function legacyAgentReads(
  m: any,
  options: LegacyAgentReadsOptions = {}
): AgentReadService {
  const hidden = new Set(options.hidden ?? []);
  const hiddenEmployers = new Set(options.hiddenEmployers ?? []);
  const hiddenCompanies = new Set(
    [...(options.hiddenCompanies ?? [])].map((c) => c.toLowerCase())
  );

  const getEntities = async (_scope: unknown, ids: readonly string[]) => {
    const wanted = [...new Set(ids)].filter((id) => !hidden.has(id));
    const found = new Map<string, any>();
    for (const id of wanted) {
      const entity = await loadOne(m, id);
      if (entity) found.set(id, entity);
    }
    const missing = wanted.filter((id) => !found.has(id));
    if (
      missing.length > 0 &&
      typeof m.entityService?.getEntitiesByIds === 'function'
    ) {
      const res = await m.entityService.getEntitiesByIds(missing);
      for (const entity of res?.success ? (res.data ?? []) : []) {
        if (!hidden.has(entity.id)) found.set(entity.id, entity);
      }
    }
    return wanted.map((id) => found.get(id)).filter(Boolean);
  };

  const reads = {
    buildScope: () => createAgentReadScope(),
    filterInScope: async (_scope: unknown, ids: readonly string[]) =>
      new Set(ids.filter((id) => !hidden.has(id))),
    isInScope: async (_scope: unknown, id: string) => !hidden.has(id),
    relationInScope: async (_scope: unknown, id: string) => !hidden.has(id),
    getEntities,
    getEntity: async (scope: unknown, id: string) =>
      (await getEntities(scope, [id]))[0] ?? null,
    searchContacts: async (
      _scope: unknown,
      o: { query: string; limit: number }
    ) => {
      const res = await m.searchService.search({
        query: o.query,
        entity_types: ['Contact'],
        limit: o.limit,
      });
      if (!res?.success || !res.data) return [];
      return res.data
        .map((r: any) => r.entity || r)
        .filter((e: any) => !hidden.has(e.id));
    },
    hybridSearch: (_scope: unknown, o: unknown) =>
      m.searchService.hybridSearch(o),
    queryEntities: (_scope: unknown, filters: unknown, o: unknown) =>
      m.entityService.queryEntities(filters, o),
    getEntityRelations: (_scope: unknown, id: string, direction?: string) =>
      direction === undefined
        ? m.relationshipService.getEntityRelations(id)
        : m.relationshipService.getEntityRelations(id, direction),
    // Story 95.3: over `relationshipService.getKnownPersonally` when mocked.
    isKnownPersonally: async (_scope: unknown, id: string) => {
      if (hidden.has(id)) return false;
      if (typeof m.relationshipService?.getKnownPersonally !== 'function') {
        return false;
      }
      const res = await m.relationshipService.getKnownPersonally(id);
      return res?.success === true && res.data?.known_personally === true;
    },
    // Story 95.6: over `searchService.findAllPaths` (the app's intro paths).
    findPath: (_scope: unknown, query: unknown) =>
      m.searchService.findAllPaths(query),
    findCommonConnections: (_scope: unknown, a: string, b: string) =>
      m.relationshipService.findCommonConnections(a, b),
    runDuplicateScan: async (
      _scope: unknown,
      o: { similarity_threshold?: number }
    ) => {
      const scan = await m.duplicateDetectionService.runFullScan({
        similarity_threshold: o.similarity_threshold,
        persist: false,
      });
      if (!scan?.success || !scan.data) {
        return { success: false, error: scan?.error };
      }
      return { success: true, data: scan.data.suggestions };
    },
    getCrmSummaryCounts: () => m.crmSummaryService.getCrmSummaryCounts(),
    hasGapEngine: () => m.insightsService !== undefined,
    gapAnalysis: (_scope: unknown, id: string) =>
      m.insightsService.gapAnalysis(id),
    gapRollup: () => m.insightsService.gapRollup(),
    gapReview: (_scope: unknown, o: unknown) => m.insightsService.gapReview(o),
    readNoteContent: async (_scope: unknown, note: any) => {
      const filePath = note.properties?.file_path;
      if (filePath) {
        try {
          const file = await m.noteFileService.readNote(filePath);
          return file?.content || null;
        } catch {
          return null;
        }
      }
      return note.properties?.content || null;
    },
    resolveContactIdByEmail: async (_scope: unknown, email: string) => {
      const id = await new KgContactEmailResolver(
        m.searchService,
        m.relationshipService
      ).resolveContactIdByEmail(email);
      if (!id) return { status: 'none' };
      return hidden.has(id) ? { status: 'hidden' } : { status: 'visible', id };
    },
    findCompanyCollision: (_scope: unknown, name: string) =>
      hiddenCompanies.has(name.trim().toLowerCase()),
    hasHiddenCompany: async (_scope: unknown, id: string) =>
      hiddenEmployers.has(id),
  };
  return reads as unknown as AgentReadService;
}

/**
 * `services` with an `agentReadService` over its own mocks, read lazily so a
 * test may replace a mock after registering the tool.
 */
export function withLegacyAgentReads<T extends object>(
  services: T,
  options?: LegacyAgentReadsOptions
): T {
  const reads = legacyAgentReads(services, options);
  return new Proxy(services, {
    get(target, prop, receiver) {
      if (prop === 'agentReadService') {
        return (target as any).agentReadService ?? reads;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}
