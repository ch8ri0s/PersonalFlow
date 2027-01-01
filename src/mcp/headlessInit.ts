/* eslint-disable no-console, security/detect-non-literal-fs-filename */
// SPDX-License-Identifier: EUPL-1.2
/**
 * Headless Service Initialization for MCP Server
 *
 * Boots a trimmed PersonalFLOW service layer without Electron.
 * Delegates to CoreServiceRegistry (shared bootstrap) + McpAdapter (MCP extras).
 *
 * Story 32.1, refactored in A1.3
 */

import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { existsSync, mkdirSync } from 'node:fs';
import type { ServiceContainer } from './types';
import type { McpServices } from '../core/composition/types';

import { CoreServiceRegistry } from '../core/composition/CoreServiceRegistry';
import { McpAdapter } from '../core/composition/adapters/McpAdapter';
import { DuplicateDetectionService } from '../services/kg/workflows/DuplicateDetectionService';
import { AuditLogService } from '../services/kg/privacy/AuditLogService';
import { ConsentService } from '../services/kg/privacy/ConsentService';
import type { EntityServiceFacade } from '../services/kg/EntityServiceFacade';
import { createReadOnlyAuditSink, type AuditLogSink } from './audit';
import { AggregationRuleRepository } from '../repositories/AggregationRuleRepository';
import { ContactSourceRecordRepository } from '../repositories/ContactSourceRecordRepository';
import { AISuggestionRepository } from '../repositories/AISuggestionRepository';
import { registerAuditRedactionOnContactDelete } from '../services/kg/workflows/suggestionApproval/auditRedactionOnContactDelete';
import { UnifiedDedupMatcher } from '../services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { AggregationRuleService } from '../services/kg/workflows/deduplication/AggregationRuleService';
import { AggregateRecomputeService } from '../services/kg/workflows/deduplication/AggregateRecomputeService';
import { InsightsService } from '../services/kg/intelligence/InsightsService';
import { CrmSummaryService } from '../services/kg/intelligence/CrmSummaryService';
import { TagNormalizationService } from '../services/kg/workflows/TagNormalizationService';
import { AgentReadService } from '../services/kg/agentSurface/AgentReadService';
import { RelationProposalService } from '../services/kg/agentSurface/RelationProposalService';
import { ProposalDuplicateMatcher } from '../services/kg/agentSurface/ProposalDuplicateMatcher';
import { SuggestionBlocklistService } from '../services/kg/workflows/suggestionApproval/SuggestionBlocklistService';
import { HistoricalDedupSweep } from '../services/kg/workflows/deduplication/HistoricalDedupSweep';
import { createStoredStateBlockingKeyService } from '../services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService';

/**
 * Resolve the database path from multiple sources.
 * Priority: CLI arg → PERSONALFLOW_DB_PATH env → default location
 */
export function resolveDbPath(cliPath?: string): string {
  if (cliPath) return cliPath;
  if (process.env.PERSONALFLOW_DB_PATH) return process.env.PERSONALFLOW_DB_PATH;

  const defaultDir = join(homedir(), '.personalflow', 'data');
  mkdirSync(defaultDir, { recursive: true });
  return join(defaultDir, 'database.db');
}

/**
 * Resolve the notes directory.
 * Priority: PERSONALFLOW_NOTES_DIR env → default location
 */
export function resolveNotesDir(): string {
  if (process.env.PERSONALFLOW_NOTES_DIR)
    return process.env.PERSONALFLOW_NOTES_DIR;

  const defaultDir = join(homedir(), '.personalflow', 'notes');
  mkdirSync(defaultDir, { recursive: true });
  return defaultDir;
}

/**
 * Map McpServices (domain-grouped) to the flat ServiceContainer expected by plugins.
 * Creates a DuplicateDetectionService instance matching the old headlessInit behavior,
 * since ServiceContainer.duplicateDetectionService expects this specific class.
 */
async function toServiceContainer(mcp: McpServices): Promise<ServiceContainer> {
  // Story 52.4 Phase 3: mirror the UnifiedDedupMatcher wiring Phase 2 added
  // for the live pipeline, so the headless MCP path's on-demand scan also
  // routes through the one-engine Fellegi-Sunter matcher.
  const aggregationRuleRepo = new AggregationRuleRepository(
    mcp.infrastructure.db as any
  );
  const contactSourceRecordRepo = new ContactSourceRecordRepository(
    mcp.infrastructure.db as any
  );
  const aggregateRecomputeService = new AggregateRecomputeService({
    ruleRepo: aggregationRuleRepo,
    sourceRecordRepo: contactSourceRecordRepo,
  });
  const aggregationRuleService = new AggregationRuleService({
    ruleRepo: aggregationRuleRepo,
    recomputeService: aggregateRecomputeService,
  });
  const unifiedDedupMatcher = new UnifiedDedupMatcher({
    sourceRecordRepo: contactSourceRecordRepo,
    aggregationRuleService,
  });

  const duplicateDetectionService = new DuplicateDetectionService(
    mcp.infrastructure.db as any,
    mcp.infrastructure.repositoryManager,
    mcp.kgCore.searchService,
    unifiedDedupMatcher
  );
  await duplicateDetectionService.initialize();

  // AD-2: another process may hold the writer lock; then nothing here writes.
  const readOnly = mcp.infrastructure.db.isReadOnly();
  if (!readOnly) {
    wireAutomaticDuplicateCheck(mcp, {
      duplicateDetectionService,
      unifiedDedupMatcher,
      contactSourceRecordRepo,
    });
  }

  // Audit sink for MCP tool invocations (#744). Same service the Settings →
  // Privacy audit log reads, so agent activity appears alongside imports and
  // exports rather than in a parallel log of its own.
  // Not initialize()d on purpose: AuditLogService writes solely through
  // entityService (already initialized by the composition root) and never
  // touches `this.db`, so BaseService's connection check would add a
  // dependency on the db handle's shape for no benefit.
  // Read-only (another process holds the writer lock, AD-2): the audit write
  // would be the only write a read tool makes, so it is skipped instead.
  const auditLogService: AuditLogSink = readOnly
    ? createReadOnlyAuditSink()
    : new AuditLogService(
        mcp.infrastructure.db as any,
        mcp.kgCore.entityService as any
      );

  // Same table the in-app Gmail scan and the Suggestions view use, so an
  // agent's propose-contact lands in the review queue the user already has.
  const aiSuggestionRepository = new AISuggestionRepository(
    mcp.infrastructure.db as any
  );
  // DW-335: a Contact deleted through this server is redacted from the
  // suggestion tables too. Redaction writes, so only on a writable database
  // (AD-2). The handler is not removed: the facade and the repository live as
  // long as this process, and there is no container teardown to hook. The
  // startup sweep is left to the app (the long-lived writer); it also covers
  // deletes made here whose redaction did not run.
  if (!readOnly) {
    registerAuditRedactionOnContactDelete(
      mcp.kgCore.entityService,
      aiSuggestionRepository
    );
  }

  const insightsService = await buildInsightsService(mcp);

  // Story 70.2: the two tools that ran SQL / built a db-backed service now
  // receive these members instead of `db`.
  const crmSummaryService = new CrmSummaryService(
    mcp.infrastructure.repositoryManager.getCrmSummaryRepository()
  );
  const tagNormalizationService = new TagNormalizationService(
    mcp.infrastructure.db,
    mcp.kgCore.entityService,
    mcp.kgCore.relationshipService
  );

  // Story 71.3: the per-call host gate reads the `legacy-unnamed` Consent.
  // No audit service on purpose: every ConsentService write audits, so this
  // instance cannot write (the headless server never writes a grant).
  const consentService = new ConsentService(
    mcp.infrastructure.db,
    mcp.kgCore.entityService as unknown as EntityServiceFacade
  );

  // Story 72.5: every tool read goes through the scoped read service. Its
  // scope probes `entity_sensitivity` per call (no migrations run here), so
  // a database the app has not migrated yet refuses every tool.
  const agentReadService = new AgentReadService({
    db: mcp.infrastructure.db,
    scopeRepository:
      mcp.infrastructure.repositoryManager.getAgentScopeRepository(),
    entityService: mcp.kgCore.entityService,
    relationshipService: mcp.kgCore.relationshipService,
    searchService: mcp.kgCore.searchService,
    duplicateDetectionService,
    crmSummaryService,
    noteFileService: mcp.noteFileService,
    insightsService,
  });

  // Story 77.2: propose-contact's near-duplicate flag, scoped like every read.
  const proposalDuplicateMatcher = new ProposalDuplicateMatcher({
    duplicateSearch: mcp.kgCore.searchService,
    matcher: unifiedDedupMatcher,
    reads: agentReadService,
  });

  return {
    agentReadService,
    proposalDuplicateMatcher,
    // Story 77.3: the proposal tools read the dismissed-email blocklist.
    suggestionBlocklist: new SuggestionBlocklistService(mcp.infrastructure.db),
    // Story 95.7: link-contacts queues its proposals in the same table.
    relationProposalService: new RelationProposalService({
      suggestionRepository: aiSuggestionRepository,
    }),
    db: mcp.infrastructure.db,
    repositoryManager: mcp.infrastructure.repositoryManager,
    transactionManager: mcp.infrastructure.transactionManager,
    entityService: mcp.kgCore.entityService,
    relationshipService: mcp.kgCore.relationshipService,
    searchService: mcp.kgCore.searchService,
    settingsService: mcp.userSettings.settingsService,
    noteFileService: mcp.noteFileService,
    duplicateDetectionService,
    entityMergeService: mcp.workflows.entityMergeService,
    contactWorkflowService: mcp.workflows.contactWorkflowService,
    contactRelationService: mcp.workflows.contactRelationService,
    auditLogService,
    crmSummaryService,
    tagNormalizationService,
    aiSuggestionRepository,
    insightsService,
    consentService,
  };
}

/**
 * DW-304: the automatic, review-only duplicate check after a contact is
 * created through the standalone MCP server, wired as `workflow-services.ts`
 * + `ElectronAdapter` wire it in the app: a `HistoricalDedupSweep` on the
 * duplicate-detection service, which the contact workflow's background
 * check calls. The caller wires it only on a writable database — the check
 * writes blocking keys and `duplicate_groups` (AD-2). There
 * is no graph-change port here, so a group queued headless appears on the
 * app's next fetch of the Duplicates queue.
 */
function wireAutomaticDuplicateCheck(
  mcp: McpServices,
  services: {
    duplicateDetectionService: DuplicateDetectionService;
    unifiedDedupMatcher: UnifiedDedupMatcher;
    contactSourceRecordRepo: ContactSourceRecordRepository;
  }
): void {
  const db = mcp.infrastructure.db;
  const historicalDedupSweep = new HistoricalDedupSweep({
    db,
    matcher: services.unifiedDedupMatcher,
    blockingKeyService: createStoredStateBlockingKeyService(
      db,
      services.contactSourceRecordRepo
    ),
    duplicateGroupRepo:
      mcp.infrastructure.repositoryManager.getDuplicateGroupRepository(),
    entityMergeService: mcp.workflows.entityMergeService,
    sourceRecordRepo: services.contactSourceRecordRepo,
  });
  services.duplicateDetectionService.setHistoricalDedupSweep(
    historicalDedupSweep
  );
  mcp.workflows.contactWorkflowService.setDuplicateDetectionService(
    services.duplicateDetectionService
  );
}

/**
 * The Epic 49 gap engine for `gap-analysis` (Story 32.8), wired as
 * `IntelligenceServiceFacade` wires it but without the facade, which pulls in
 * the AI provider: the gap readers need none (Epic 49 Principle 6). Nothing in
 * its construction writes, so it is safe on the read-only connection (AD-2).
 * A failure leaves it undefined rather than failing the boot; the tool then
 * reports gap analysis as unavailable.
 */
async function buildInsightsService(
  mcp: McpServices
): Promise<InsightsService | undefined> {
  try {
    const insightsService = new InsightsService(
      mcp.infrastructure.db as any,
      mcp.kgCore.entityService,
      mcp.kgCore.searchService,
      mcp.kgCore.relationshipService
    );
    await insightsService.initialize();
    return insightsService;
  } catch (error) {
    console.error(
      `[MCP] Gap analysis unavailable: ${error instanceof Error ? error.message : String(error)}`
    );
    return undefined;
  }
}

/**
 * Initialize all services needed by MCP plugins — no Electron required.
 */
export async function headlessInit(dbPath?: string): Promise<ServiceContainer> {
  const resolvedDbPath = resolveDbPath(dbPath);
  const notesDir = resolveNotesDir();

  // Ensure parent directory exists for the database
  const dbDir = dirname(resolvedDbPath);
  mkdirSync(dbDir, { recursive: true });

  const isNewDb = !existsSync(resolvedDbPath);

  // Phase 1-4: Shared services via CoreServiceRegistry
  const registry = new CoreServiceRegistry();
  const shared = await registry.bootstrap({
    dbPath: resolvedDbPath,
    busyTimeout: 5000,
  });

  if (isNewDb) {
    console.error(`Database created and initialized at ${resolvedDbPath}`);
  }

  // Phase 5: MCP-specific services
  // If anything after bootstrap() fails, shut down the registry so the DB
  // connection is closed and the WAL is checkpointed before we throw.
  try {
    const adapter = new McpAdapter();
    const mcpServices = await adapter.bootstrap(shared, notesDir);
    return await toServiceContainer(mcpServices);
  } catch (error) {
    await registry.shutdown();
    throw error;
  }
}
