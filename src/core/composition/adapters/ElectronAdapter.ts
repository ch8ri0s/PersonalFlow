/*
 * EUPL-1.2 License
 *
 * Copyright (c) 2024 PersonalFLOW Contributors
 *
 * Licensed under the EUPL, Version 1.2 or – as soon they will be approved
 * by the European Commission – subsequent versions of the EUPL (the "Licence");
 * You may not use this work except in compliance with the Licence.
 * You may obtain a copy of the Licence at:
 * https://joinup.ec.europa.eu/software/page/eupl
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the Licence is distributed on an "AS IS" basis,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the Licence for the specific language governing permissions and
 * limitations under the Licence.
 */

/**
 * ElectronAdapter — layers Electron-only services on top of SharedServices.
 *
 * Delegates to the existing phase-init modules for intelligence, integrations,
 * workflows (with AI wiring), and CSV import. Creates standalone services for
 * activity registry, note files, and AI suggestions.
 *
 * Epic A1 — Story A1.3
 */

import { initializeIntelligenceServices } from '../../../electron/initialization/intelligence-services';
import {
  initializeIntegrationServices,
  setContactWorkflowService,
} from '../../../electron/initialization/integration-services';
import { initializeWorkflowServices } from '../../../electron/initialization/workflow-services';
import { setContactSyncSweepRunner } from '../../../electron/initialization/contactSyncWiring';
import { setContactDedupChecker } from '../../../electron/initialization/contactDedupWiring';
import { initializeCSVImportServices } from '../../../electron/serviceInitialization';
import { createDuplicatesFacade } from '../../../services/kg/workflows/duplicates';
import { NoteFileService } from '../../../services/kg/NoteFileService';
import { ActivityRegistryService } from '../../../services/kg/orchestration/ActivityRegistryService';
import { AISuggestionRepository } from '../../../repositories/AISuggestionRepository';
import { registerAuditRedactionOnContactDelete } from '../../../services/kg/workflows/suggestionApproval/auditRedactionOnContactDelete';
import { SecureConfigService } from '../../../services/kg/SecureConfigService';
import { ConsentService } from '../../../services/kg/privacy/ConsentService';
import { AuditLogService } from '../../../services/kg/privacy/AuditLogService';
import { AgentHostGrantService } from '../../../services/kg/privacy/AgentHostGrantService';
import { AGENT_CATALOG } from '../../../mcp/catalog/entries';
import type { EntityServiceFacade } from '../../../services/kg/EntityServiceFacade';

import type {
  SharedServices,
  ElectronServices,
  IntelligenceServices,
  ElectronWorkflowServices,
  PrivacyHostServices,
} from '../types';

/** Options for ElectronAdapter.bootstrap(). */
export interface ElectronBootstrapOptions {
  notesPath: string;
}

export class ElectronAdapter {
  async bootstrap(
    shared: SharedServices,
    options: ElectronBootstrapOptions
  ): Promise<ElectronServices> {
    const { infrastructure, kgCore, userSettings } = shared;
    const { db, transactionManager, validationService, repositoryManager } =
      infrastructure;
    const { htmlParserService, structuredOutputValidator } = infrastructure;
    const { entityService, relationshipService, searchService } = kgCore;
    const { settingsService } = userSettings;

    // Shared security/consent services — created once, reused across phases
    // and injected into privacy handlers (single ConsentService authority).
    const secureConfigService = new SecureConfigService(db);
    await secureConfigService.initialize();
    const auditLogService = new AuditLogService(
      db,
      entityService as unknown as EntityServiceFacade,
      repositoryManager.getAgentActivityRepository()
    );
    await auditLogService.initialize();
    const consentService = new ConsentService(
      db,
      entityService as unknown as EntityServiceFacade,
      auditLogService
    );
    await consentService.initialize();
    // Story 71.3: one per-host grant writer, beside the one ConsentService.
    const agentHostGrantService = new AgentHostGrantService({
      repository: repositoryManager.getAgentHostGrantRepository(),
      consentService,
      auditLogService,
      tools: AGENT_CATALOG.map((entry) => ({
        name: entry.name,
        class: entry.class,
      })),
    });
    const privacy: PrivacyHostServices = {
      consentService,
      auditLogService,
      secureConfigService,
      agentHostGrantService,
    };

    // Phase 5: Intelligence (AI)
    const intelligenceResult = await initializeIntelligenceServices(db, {
      repositoryManager,
      kgEntityService: entityService,
      kgRelationshipService: relationshipService,
      kgSearchService: searchService,
      htmlParserService,
      structuredOutputValidator,
      kgSettingsService: settingsService,
      secureConfigService,
      consentService,
      graphChangePort: infrastructure.graphChangePort,
    });

    const intelligence: IntelligenceServices = {
      intelligenceService: intelligenceResult.kgIntelligenceService,
      transformersService: intelligenceResult.transformersService,
      aiProviderManager: intelligenceResult.aiProviderManager,
      entityEmbeddingService: intelligenceResult.entityEmbeddingService,
      llmRegistry: intelligenceResult.llmRegistry,
    };

    // Standalone services (created before integrations — Gmail plugin needs them)
    // ActivityRegistryService consumes the raw better-sqlite3 handle synchronously;
    // IDatabaseAccess.db is the sanctioned accessor for handing it over (no `as any`).
    const activityRegistryService = new ActivityRegistryService(
      db.db ? { db: db.db } : null
    );
    const noteFileService = new NoteFileService(options.notesPath);
    // AD-28 (Story 80.3): every suggestion write announces itself.
    const suggestionRepository = new AISuggestionRepository(db as any, {
      graphChangePort: infrastructure.graphChangePort,
    });
    // DW-335: a deleted Contact is redacted from the suggestion tables. The
    // handler is not removed: the facade and the repository live as long as
    // the app process, and the adapter has no teardown (shutdown closes the
    // database). The startup sweep (`startStartupBackfills`) retries misses.
    registerAuditRedactionOnContactDelete(entityService, suggestionRepository);

    // Phase 6: Integrations
    const integrations = await initializeIntegrationServices(db, {
      kgEntityService: entityService,
      kgRelationshipService: relationshipService,
      kgSearchService: searchService,
      kgSettingsService: settingsService,
      transactionManager,
      suggestionRepository,
      activityRegistryService,
      consentService,
      graphChangePort: infrastructure.graphChangePort,
    });

    // Phase 3 (extended): Workflows with AI dependencies
    const workflowResult = await initializeWorkflowServices(db, {
      kgEntityService: entityService,
      kgRelationshipService: relationshipService,
      kgSearchService: searchService,
      kgIntelligenceService: intelligence.intelligenceService,
      transactionManager,
      validationService,
      opikService: integrations.opikService,
      graphChangePort: infrastructure.graphChangePort,
    });

    // Note: `duplicatesFacade` is composed AFTER initializeCSVImportServices()
    // returns the third dependency (duplicateDetectionService); see below.
    // We declare it here as `null` and overwrite, then narrow the type when
    // returning. Avoids re-declaring the workflows object.
    const workflows = {
      workflowService: workflowResult.kgWorkflowService,
      entityMergeService: workflowResult.kgEntityMergeService,
      contactWorkflowService: workflowResult.kgContactWorkflowService,
      contactRelationService: workflowResult.kgContactRelationService,
      duplicateReviewService: workflowResult.kgDuplicateReviewService,
      contactHydrationService: workflowResult.contactHydrationService,
      deduplicationService: workflowResult.deduplicationService,
    } as Omit<ElectronWorkflowServices, 'duplicatesFacade'>;

    // Story 35.1: Wire the ContactWorkflowService into the LinkedIn plugin context.
    // Plugins captured a lazy getter during loadAll(); this fills it.
    setContactWorkflowService(workflowResult.kgContactWorkflowService);

    // Phase 7: CSV Import
    // Story 5.14: pass deep-scan deps so the first dedup run after Gmail
    // onboarding refreshes the full mailbox first. Plugins have already
    // loaded in Phase 6, so the GmailPlugin's scanService is reachable via
    // pluginRegistry by the time `runFullScan` actually fires.
    const csvImport = await initializeCSVImportServices(db, {
      repositoryManager,
      kgEntityService: entityService,
      kgRelationshipService: relationshipService,
      kgSearchService: searchService,
      validationService,
      transactionManager,
      // Pass ContactRelationService so bulk imports write Email,
      // Phone, and works_at relations — not just the Contact entity.
      // Story 10.1 C2 fix.
      kgContactRelationService: workflowResult.kgContactRelationService,
      kgSettingsService: settingsService,
      // Story 52.7 Phase B: wires DuplicateDetectionService.runHistoricalSweep().
      historicalDedupSweep: workflowResult.historicalDedupSweep,
      getGmailScanService: () => {
        // Plugin registry resolution is deferred to call time so we always
        // see the current plugin state — Gmail can be enabled/disabled at
        // runtime without requiring the dedup service to be re-wired.
        const entry = integrations.pluginRegistry.getPlugin('gmail');
        const plugin = entry?.plugin as { scanService?: unknown } | undefined;
        return plugin?.scanService ?? null;
      },
    });

    // Story 54.2: plugins loaded in Phase 6, before duplicate detection
    // existed — hand the first-sync dedup sweep its runner now.
    setContactSyncSweepRunner(csvImport.duplicateDetectionService);
    // DW-282: the background duplicate check after a facade create and the
    // plugins' `contactDedup` port both run the targeted, review-only check
    // through duplicate detection, which only exists from this phase on.
    workflowResult.kgContactWorkflowService.setDuplicateDetectionService(
      csvImport.duplicateDetectionService
    );
    setContactDedupChecker(csvImport.duplicateDetectionService);

    // Compose the workflow-tier duplicates facade now that all three
    // underlying services are in scope (review + merge from workflowResult,
    // detect from csvImport). This is PR 3a of the dedup deepening — adds
    // the facade alongside the existing services; future PRs migrate
    // handlers + MCP to consume `workflows.duplicatesFacade` and retire
    // the per-service references.
    const duplicatesFacade = createDuplicatesFacade({
      detect: csvImport.duplicateDetectionService,
      review: workflowResult.kgDuplicateReviewService,
      merge: workflowResult.kgEntityMergeService,
    });

    const electronWorkflows: ElectronWorkflowServices = {
      ...workflows,
      duplicatesFacade,
    };

    return {
      infrastructure,
      kgCore,
      userSettings,
      workflows: electronWorkflows,
      intelligence,
      integrations,
      csvImport,
      privacy,
      noteFileService,
      activityRegistryService,
      connectorAnalytics: null,
      suggestionRepository,
    };
  }
}
