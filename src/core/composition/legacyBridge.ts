// SPDX-License-Identifier: EUPL-1.2

/**
 * @deprecated This bridge exists for backward compatibility only.
 *   Owner: Epic A1. Exit condition: all handlers accept typed containers (Epic A3).
 *   Remove this file and src/types/serviceManager.ts when migration is complete.
 */

import type { Services } from '../../types/serviceManager';
import type { ElectronServices } from './types';
import { EntityProjectionService } from '../../services/kg/EntityProjectionService';
import { RelationshipInferenceService } from '../../services/kg/relationship/RelationshipInferenceService';
import { AuditLogService } from '../../services/kg/privacy/AuditLogService';
import { SurvivorshipService } from '../../services/kg/workflows/survivorship/SurvivorshipService';
import { ContactSourceRecordRepository } from '../../repositories/ContactSourceRecordRepository';
import { FieldPinRepository } from '../../repositories/FieldPinRepository';

/**
 * Maps the strongly-typed {@link ElectronServices} container to the legacy flat
 * {@link Services} bag so that existing IPC handlers continue to receive the
 * shape they expect during incremental migration.
 *
 * @deprecated Use typed domain containers directly instead. This bridge is
 *   scheduled for removal once all handlers have been migrated (Epic A3).
 */
export function toLegacyServices(electron: ElectronServices): Services {
  return {
    // Core Infrastructure
    db: electron.infrastructure.db as any,
    opikService: electron.integrations.opikService as any,

    // AI Process Management
    llmRegistry: electron.intelligence.llmRegistry as any,
    aiProviderManager: electron.intelligence.aiProviderManager as any,

    // KG Services
    kgEntityService: electron.kgCore.entityService,
    kgRelationshipService: electron.kgCore.relationshipService,
    // Co-attendance inference (slice 1). Constructed here like
    // EntityProjectionService — it composes existing core services + a fresh
    // AuditLogService for the write paths' audit trail.
    kgRelationshipInferenceService: new RelationshipInferenceService({
      relationshipService: electron.kgCore.relationshipService,
      entityService: electron.kgCore.entityService,
      suggestionRepo: electron.suggestionRepository,
      auditService: new AuditLogService(
        electron.infrastructure.db as never,
        electron.kgCore.entityService
      ),
    }),
    kgSearchService: electron.kgCore.searchService,
    kgIntelligenceService: electron.intelligence.intelligenceService as any,
    kgWorkflowService: electron.workflows.workflowService as any,
    kgEntityMergeService: electron.workflows.entityMergeService as any,
    kgContactWorkflowService: electron.workflows.contactWorkflowService as any,
    kgContactRelationService: electron.workflows.contactRelationService as any,
    kgDuplicateReviewService: electron.workflows.duplicateReviewService as any,
    duplicatesFacade: electron.workflows.duplicatesFacade as any,
    // Epic A3.1 fix: previously mapped to workflows.deduplicationService,
    // which has no runFullScan/getDuplicateSuggestions/checkSingleContact
    // methods — duplicateHandlers calls would silently no-op via optional
    // chaining. Wire the real DuplicateDetectionService instance.
    kgDuplicateDetectionService: electron.csvImport.duplicateDetectionService,
    contactHydrationService: electron.workflows.contactHydrationService as any,
    kgSettingsService: electron.userSettings.settingsService as any,
    kgUserService: electron.userSettings.userService as any,
    kgUserEmailService: electron.userSettings.userEmailService as any,

    // CSV Import
    csvParserService: electron.csvImport.csvParserService as any,
    columnMappingService: electron.csvImport.columnMappingService as any,
    duplicateDetectionService: electron.csvImport
      .duplicateDetectionService as any,
    bulkImportService: electron.csvImport.bulkImportService as any,
    validationService: electron.infrastructure.validationService as any,
    entityService: electron.kgCore.entityService as any, // backward compat alias

    // Integration
    // Apple Contacts services are now managed by AppleContactsPlugin (Story 36.1).
    // Handlers that previously read services.appleSyncService will get null,
    // which they already handle gracefully with null-checks.
    appleSyncService: null,
    macContactsChangeService: null,
    autoSyncScheduler: null,
    writeBackQueueService: null,
    conflictDetectionService: null,
    postHogAnalyticsService: electron.integrations.postHogService as any,
    // Gmail services are now managed by GmailPlugin (Story 34.2).
    gmailService: null,
    gmailScanService: null,
    // LinkedIn services are now managed by LinkedInPlugin (Story 35.1).
    linkedInService: null,
    analyticsService: null, // deprecated
    connectorAnalytics: electron.connectorAnalytics as any,
    suggestionRepository: electron.suggestionRepository as any,

    // Navigation & Network
    navigationTrackingService: electron.integrations
      .navigationTrackingService as any,
    networkStatusService: electron.integrations.networkStatusService as any,
    offlineQueueService: electron.integrations.offlineQueueService as any,
    pluginRegistry: electron.integrations.pluginRegistry,

    // Activity & Notes
    activityRegistryService: electron.activityRegistryService as any,
    noteFileService: electron.noteFileService as any,

    // Entity Projection (Architecture Correction Step 3). Story 52.5 Phase
    // B: wires the read-time survivorship overlay — golden-view deps are
    // constructed straight from `db` (same self-construction pattern as
    // ContactWorkflowFacade's own ContactSourceRecordRepository).
    entityProjectionService: new EntityProjectionService(
      electron.infrastructure.db as any,
      electron.workflows.contactHydrationService as any,
      {
        survivorshipService: new SurvivorshipService(),
        contactSourceRecordRepo: new ContactSourceRecordRepository(
          electron.infrastructure.db as any
        ),
        fieldPinRepo: new FieldPinRepository(electron.infrastructure.db as any),
      }
    ),

    // Legacy aliases
    contactService: null,
    settingsService: electron.userSettings.settingsService as any,
    userService: electron.userSettings.userService as any,
  } as Services;
}
