// SPDX-License-Identifier: EUPL-1.2
/**
 * The agent service pack (Story 70.2, AD-22): the one approved composition
 * site that turns the live `ElectronServices` tree into what the ledger
 * dispatcher's tools receive.
 *
 * Service members only, plus the two interim repository reaches with their
 * exit stories (`repositoryManager` → 78.1, `aiSuggestionRepository` → 77.6).
 * Nothing from `intelligence`, `integrations` or `csvImport` as a group, no
 * `db` and no `IDatabaseAccess` reaches a tool:
 *
 * - `duplicateDetectionService` is picked out of `csvImport`, not the group.
 * - `InsightsService` lives only inside `IntelligenceServiceFacade`, which
 *   pulls in the AI provider. Built here from `db`, the KG core and the
 *   graph-change port, as `headlessInit` builds it, so the pack never touches
 *   `IntelligenceServices`. A failure leaves it undefined; `gap-analysis`
 *   then reports itself unavailable.
 * - `CrmSummaryService` and `TagNormalizationService` keep `crm-summary` and
 *   `update-contact` off the database handle.
 * - Story 72.5: the read services (entity, search, duplicate scan, CRM
 *   summary, notes, gap engine) are wrapped in one `AgentReadService`, whose
 *   every method takes the call's `AgentReadScope`. Only that service and
 *   the write members (narrowed to their write methods) reach a tool.
 * - Story 77.2: `propose-contact`'s near-duplicate scorer recalls through the
 *   search facade and filters every candidate through that same scope.
 * - Story 77.3: the dismissed-email blocklist, narrowed to its batch read, so
 *   the proposal tools refuse an address the user dismissed.
 * - Story 95.7: `link-contacts`' relation proposals, read and written
 *   through the suggestion repository behind a service.
 *
 * Call sites: `installAgentDispatcher` only (guarded by
 * `tests/unit/architecture/composition-root-gate.test.ts`).
 */

import type { ElectronServices } from '../types';
import type { AgentHandlerServices } from '../../../mcp/catalog/handlerTypes';
import { InsightsService } from '../../../services/kg/intelligence/InsightsService';
import { CrmSummaryService } from '../../../services/kg/intelligence/CrmSummaryService';
import { TagNormalizationService } from '../../../services/kg/workflows/TagNormalizationService';
import { AgentReadService } from '../../../services/kg/agentSurface/AgentReadService';
import { ProposalDuplicateMatcher } from '../../../services/kg/agentSurface/ProposalDuplicateMatcher';
import { SuggestionBlocklistService } from '../../../services/kg/workflows/suggestionApproval/SuggestionBlocklistService';
import { RelationProposalService } from '../../../services/kg/agentSurface/RelationProposalService';
import { UnifiedDedupMatcher } from '../../../services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { logger } from '../../../utils/logger';

async function buildInsightsService(
  services: ElectronServices
): Promise<InsightsService | undefined> {
  const { db, graphChangePort } = services.infrastructure;
  const { entityService, searchService, relationshipService } = services.kgCore;
  try {
    const insightsService = new InsightsService(
      db,
      entityService,
      searchService,
      relationshipService,
      graphChangePort
    );
    await insightsService.initialize();
    return insightsService;
  } catch (error) {
    logger.warn('Agent surface: gap analysis unavailable', {
      error: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  }
}

/** Build the agent service pack from the live Electron service tree. */
export async function buildAgentSurfaceServices(
  services: ElectronServices
): Promise<AgentHandlerServices> {
  const { db, repositoryManager } = services.infrastructure;
  const { entityService, relationshipService, searchService } = services.kgCore;

  // Story 72.5: every tool read goes through the scoped read service; the
  // raw read services stay inside it and never reach a tool.
  const agentReadService = new AgentReadService({
    db,
    scopeRepository: repositoryManager.getAgentScopeRepository(),
    entityService,
    relationshipService,
    searchService,
    duplicateDetectionService: services.csvImport.duplicateDetectionService,
    crmSummaryService: new CrmSummaryService(
      repositoryManager.getCrmSummaryRepository()
    ),
    noteFileService: services.noteFileService,
    insightsService: await buildInsightsService(services),
  });

  return {
    agentReadService,
    // Story 77.2: a proposed person has no entity id yet, so the matcher's
    // same-source / keep-separate inputs (both keyed on two ids) never
    // apply; a bare matcher scores exactly as the wired one would.
    proposalDuplicateMatcher: new ProposalDuplicateMatcher({
      duplicateSearch: searchService,
      matcher: new UnifiedDedupMatcher(),
      reads: agentReadService,
    }),
    suggestionBlocklist: new SuggestionBlocklistService(db),
    relationProposalService: new RelationProposalService({
      suggestionRepository: services.suggestionRepository,
    }),
    relationshipService,
    contactWorkflowService: services.workflows.contactWorkflowService,
    contactRelationService: services.workflows.contactRelationService,
    auditLogService: services.privacy.auditLogService,
    tagNormalizationService: new TagNormalizationService(
      db,
      entityService,
      relationshipService
    ),
    // Interim reaches (exit 78.1 / 77.6).
    repositoryManager,
    aiSuggestionRepository: services.suggestionRepository,
  };
}
