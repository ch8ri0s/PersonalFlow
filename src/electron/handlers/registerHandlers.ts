// SPDX-License-Identifier: EUPL-1.2
/**
 * Main Handler Registration using Factory Pattern
 * Centralizes all IPC handler registration with validation and rate limiting
 *
 * ARCHITECTURAL POLICY: NO ACCOUNT REQUIRED
 * PersonalFlow is a local-first desktop CRM. No IPC handler should ever require
 * external authentication, account creation, or login. The UserSessionManager
 * auto-provisions a local-only user on first launch. OAuth tokens for optional
 * integrations (Gmail, LinkedIn) are separate from "user accounts" and do not
 * gate core functionality. Any future cloud features must be strictly opt-in.
 */
import { BrowserWindow } from 'electron';
import { IPCHandlerFactory } from './ipcHandlerFactory';
import { Services } from '../../types/serviceManager';
import { logger } from '../../utils/logger';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { userSessionManager } from '../../utils/userSessionManager';

// Import all migrated handler modules (Factory Pattern)
import { registerEntityHandlers } from './migrated/entityHandlers';
import { registerRelationHandlers } from './migrated/relationHandlers';
import { registerRelationInferenceHandlers } from './migrated/relationInferenceHandlers';
import { registerSearchHandlers } from './migrated/searchHandlers';
import { registerSettingsHandlers } from './migrated/settingsHandlers';
import { registerContactWorkflowHandlers } from './migrated/contactWorkflowHandlers';
import { registerMergeWorkflowHandlers } from './migrated/mergeWorkflowHandlers';
import { registerImportWorkflowHandlers } from './migrated/importWorkflowHandlers';
import { registerIntelligenceHandlers } from './migrated/intelligenceHandlers';
import { registerContactIntelligenceHandlers } from './migrated/contactIntelligenceHandlers';
import { registerRelationshipHandlers } from './migrated/relationshipHandlers';
import { registerUserHandlers } from './migrated/userHandlers';
import { registerAnalyticsHandlers } from './migrated/analyticsHandlers';
// LinkedIn handlers are registered by LinkedInPlugin via PluginRegistry (Story 35.1)
// Gmail handlers are registered by GmailPlugin via PluginRegistry (Story 34.2)
// Mac Contact handlers are registered by AppleContactsPlugin via PluginRegistry (Story 36.1)
import { registerAiHandlers } from './migrated/aiHandlers';
import { registerAiProviderHandlers } from './migrated/aiProviderHandlers';
import { registerSystemHandlers as registerSystemHandlersFactory } from './migrated/systemHandlers';
import { registerUpdateHandlers } from './migrated/updateHandlers';
import { registerCompanyHandlers } from './migrated/companyHandlers';
import { registerConnectorHandlers } from './migrated/connectorHandlers';
import { registerBulkImportHandlers } from './migrated/bulkImportHandlers';
import { registerDuplicateHandlers } from './migrated/duplicateHandlers';
import { registerMergeHandlers } from './migrated/mergeHandlers';
import { registerContactDetailHandlers } from './migrated/contact/contactDetailHandlers';
import { registerContactCompanyHandlers } from './migrated/contact/contactCompanyHandlers';
import { registerContactTagHandlers } from './migrated/contact/contactTagHandlers';
import { registerContactBulkOperationsHandlers } from './migrated/contact/contactBulkOperationsHandlers';
import {
  registerMergeFieldSelectionHandlers,
  type MergeFieldSelectionHandlerDependencies,
} from './migrated/mergeFieldSelectionHandlers';
import { registerSuggestionHandlers } from './migrated/suggestionHandlers';
import { registerBookmarkHandlers } from './migrated/bookmarkHandlers';
import { registerNavigationHandlers } from './migrated/navigationHandlers';
import {
  registerPrivacyHandlers,
  getSharedAuditLogService,
} from './migrated/privacyHandlers';
import { registerExportHandlers } from './migrated/exportHandlers';
import { registerNetworkHandlers } from './migrated/networkHandlers';
import { registerActivityHandlers } from './migrated/activityHandlers';
import { registerTagHandlers } from './migrated/tagHandlers';
import { registerEmailTagWorkflowHandlers } from './migrated/emailTagWorkflowHandlers';
import { registerChatHandlers } from './migrated/chatHandlers';
import { registerExtensionIntentHandlers } from './migrated/kg-extension-intent';
import { registerProvenanceHandlers } from './migrated/provenanceHandlers';
import { registerSyncConflictHandlers } from './migrated/syncConflictHandlers';
import { SyncConflictRepository } from '../../services/kg/sync/SyncConflictRepository';
import { SyncStatusRepository } from '../../services/kg/sync/SyncStatusRepository';
import { ConflictResolutionService } from '../../services/kg/sync/ConflictResolutionService';
import { FieldProvenanceRepository } from '../../repositories/FieldProvenanceRepository';
import { FieldPinRepository } from '../../repositories/FieldPinRepository';
import { ContactInteractionRepository } from '../../repositories/ContactInteractionRepository';
import { JobChangeHintSuppressionRepository } from '../../repositories/JobChangeHintSuppressionRepository';
import { JobChangeHintService } from '../../services/kg/workflows/JobChangeHintService';
import { KgJobChangeContextReader } from '../../services/kg/workflows/email-metadata/KgJobChangeContextReader';
import { ContactSourceRecordRepository } from '../../repositories/ContactSourceRecordRepository';
import { SurvivorshipService } from '../../services/kg/workflows/survivorship/SurvivorshipService';
import { registerLinkedInTabHandlers } from './migrated/linkedinTabHandlers';
import { LinkedInTabBrowserService } from '../services/linkedinTabBrowserService';
import { ObservationRepository } from '../../repositories/ObservationRepository';
import { TransactionManager } from '../../services/kg/TransactionManager';
import { MergeFieldSelectionService } from '../../services/kg/workflows/merge/MergeFieldSelectionService';
import { DuplicateGroupRepository } from '../../repositories/DuplicateGroupRepository';
// GmailScanAdapter is now managed by GmailPlugin — no longer imported here

let factory: IPCHandlerFactory | null = null;
let linkedInTabBrowserService: LinkedInTabBrowserService | null = null;

/**
 * Helper to register and log a handler module
 */
function registerAndLog(
  name: string,
  factory: IPCHandlerFactory,
  registerFn: (factory: IPCHandlerFactory, services: Services) => void,
  services: Services
): void {
  const beforeCount = factory.getMetrics().totalHandlers;
  registerFn(factory, services);
  const handlerCount = factory.getMetrics().totalHandlers - beforeCount;
  logger.info(`  ✓ ${name}: ${handlerCount} channels registered`);
}

/**
 * Epic 64 — macOS extension intents arriving from personalFlowBroker.
 *
 * The same execution path is also driven directly (no IPC) by
 * `ExtensionIntentSocketServer`, since a launchd agent has no `ipcRenderer`.
 */
function registerMacosExtensionHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // `log_interaction` writes an observation; null before the DB is ready, the
  // same boot-time gating used for the entity handler's observation repo.
  const observationRepository = services.db
    ? new ObservationRepository(services.db)
    : null;
  registerAndLog(
    'macOS extension intent handlers',
    factory,
    (f, s) =>
      registerExtensionIntentHandlers(f, {
        kgEntityService: s.kgEntityService,
        kgSearchService: s.kgSearchService,
        observationRepository,
      }),
    services
  );
}

/**
 * Register core Knowledge Graph handlers
 */
function registerCoreHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // Construct ObservationRepository once and inject into the entity
  // handler's narrow services bag via an adapter. P10 — optional audit
  // observation on every `kg:entity:update` when the caller attaches an
  // `observation` payload. Silently no-ops when `db` isn't ready (boot
  // time).
  const sharedObservationRepo = services.db
    ? new ObservationRepository(services.db)
    : null;
  // Story 52.1 Phase B — raw source-record tap for `kg:entity:update`.
  // Same null-when-db-not-ready pattern as sharedObservationRepo above.
  const sharedContactSourceRecordRepo = services.db
    ? new ContactSourceRecordRepository(services.db)
    : null;
  // Story 52.5 Phase B — provenance-on-write tap for `kg:entity:update`.
  // fieldProvenanceRepo needs `db`; survivorshipService is stateless and
  // can always be constructed, but there's nothing for it to do without
  // the other two so it's gated the same way for consistency.
  const sharedFieldProvenanceRepo = services.db
    ? new FieldProvenanceRepository(services.db)
    : null;
  const sharedSurvivorshipService = services.db
    ? new SurvivorshipService()
    : null;
  // Story 52.5 review — pins feed the provenance-on-write golden view so a
  // pinned field's provenance matches what the read overlay displays (AC4).
  const sharedFieldPinRepo = services.db
    ? new FieldPinRepository(services.db)
    : null;
  registerAndLog(
    'Entity handlers',
    factory,
    (f, s) =>
      registerEntityHandlers(f, {
        kgEntityService: s.kgEntityService,
        entityProjectionService: s.entityProjectionService,
        observationRepository: sharedObservationRepo,
        contactSourceRecordRepository: sharedContactSourceRecordRepo,
        fieldProvenanceRepository: sharedFieldProvenanceRepo,
        survivorshipService: sharedSurvivorshipService,
        fieldPinRepository: sharedFieldPinRepo,
      }),
    services
  );
  registerAndLog(
    'Relation handlers',
    factory,
    registerRelationHandlers,
    services
  );
  registerAndLog(
    'Relation inference handlers',
    factory,
    registerRelationInferenceHandlers,
    services
  );
  registerAndLog('Search handlers', factory, registerSearchHandlers, services);
  registerAndLog(
    'Settings handlers',
    factory,
    registerSettingsHandlers,
    services
  );
  registerAndLog(
    'Contact workflow handlers',
    factory,
    registerContactWorkflowHandlers,
    services
  );
  registerAndLog(
    'Merge workflow handlers',
    factory,
    registerMergeWorkflowHandlers,
    services
  );
  registerAndLog(
    'Import workflow handlers',
    factory,
    registerImportWorkflowHandlers,
    services
  );
}

/**
 * Register intelligence handlers
 */
function registerIntelligenceHandlersGroup(
  factory: IPCHandlerFactory,
  services: Services
): void {
  registerAndLog(
    'Intelligence handlers',
    factory,
    registerIntelligenceHandlers,
    services
  );
  registerAndLog(
    'Contact intelligence handlers',
    factory,
    registerContactIntelligenceHandlers,
    services
  );
  registerAndLog('User handlers', factory, registerUserHandlers, services);
  // Story 55.2 (Epic 55) — reconnect suggestions
  // (relationship:getEngagementSuggestions).
  registerAndLog(
    'Relationship handlers',
    factory,
    registerRelationshipHandlers,
    services
  );
}

/**
 * Register integration handlers
 */
function registerIntegrationHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  registerAndLog(
    'Analytics handlers',
    factory,
    registerAnalyticsHandlers,
    services
  );
  // LinkedIn handlers are registered by LinkedInPlugin.onLoad() via PluginRegistry (Story 35.1)
  // Gmail handlers are registered by GmailPlugin.onLoad() via PluginRegistry (Story 34.2)
  // Mac Contact handlers are registered by AppleContactsPlugin.onLoad() via PluginRegistry (Story 36.1)

  registerAndLog('AI handlers', factory, registerAiHandlers, services);
  registerAndLog(
    'AI provider handlers',
    factory,
    registerAiProviderHandlers,
    services
  );
  registerAndLog(
    'System handlers',
    factory,
    registerSystemHandlersFactory,
    services
  );
  registerAndLog('Update handlers', factory, registerUpdateHandlers, services);
  registerAndLog(
    'Network handlers',
    factory,
    registerNetworkHandlers,
    services
  );
  registerAndLog(
    'Company handlers',
    factory,
    registerCompanyHandlers,
    services
  );
  registerAndLog(
    'Connector handlers',
    factory,
    registerConnectorHandlers,
    services
  );
  registerAndLog(
    'Duplicate handlers',
    factory,
    registerDuplicateHandlers,
    services
  );
  registerAndLog('Merge handlers', factory, registerMergeHandlers, services);

  // Contact detail handlers (Feature: 006)
  registerAndLog(
    'Contact detail handlers',
    factory,
    registerContactDetailHandlers,
    services
  );
  registerAndLog(
    'Contact company handlers',
    factory,
    registerContactCompanyHandlers,
    services
  );
  registerAndLog(
    'Contact tag handlers',
    factory,
    registerContactTagHandlers,
    services
  );
  registerAndLog(
    'Contact bulk operations handlers',
    factory,
    registerContactBulkOperationsHandlers,
    services
  );
  registerAndLog(
    'Suggestion handlers',
    factory,
    registerSuggestionHandlers,
    services
  );
  registerAndLog(
    'Bookmark handlers',
    factory,
    registerBookmarkHandlers,
    services
  );
  registerAndLog(
    'Navigation handlers',
    factory,
    registerNavigationHandlers,
    services
  );
  registerAndLog(
    'Activity handlers',
    factory,
    registerActivityHandlers,
    services
  );
  registerAndLog('Tag handlers', factory, registerTagHandlers, services);
  registerMacosExtensionHandlers(factory, services);
  // Story 55.4 — the Gmail tag pass also records per-contact email
  // interactions when the interaction store is available (null before the DB
  // is ready, matching the sharedFieldPinRepo boot-time gating above).
  const sharedContactInteractionRepo = services.db
    ? new ContactInteractionRepository(services.db)
    : null;
  // Story 55.6 — the same Gmail pass also evaluates inbound senders for a
  // new-corporate-domain job-change mismatch and emits a `job_change` hint.
  // Null before the DB / suggestion repo are ready (boot-time gating), matching
  // the interaction-repo gating above.
  const jobChangeHintService =
    services.db && services.suggestionRepository
      ? new JobChangeHintService({
          contextReader: new KgJobChangeContextReader(services.db),
          suggestionRepo: services.suggestionRepository,
          suppression: new JobChangeHintSuppressionRepository(services.db),
        })
      : null;
  registerAndLog(
    'Email/calendar tag workflow handlers',
    factory,
    (f, s) =>
      registerEmailTagWorkflowHandlers(f, {
        kgEntityService: s.kgEntityService,
        kgSearchService: s.kgSearchService,
        kgRelationshipService: s.kgRelationshipService,
        suggestionRepository: s.suggestionRepository,
        pluginRegistry: s.pluginRegistry,
        contactInteractionRepository: sharedContactInteractionRepo,
        jobChangeHintService,
      }),
    services
  );

  // Epic 39 — field provenance (Story 39.2)
  if (services.db) {
    const fieldProvenanceRepo = new FieldProvenanceRepository(services.db);
    registerProvenanceHandlers(factory, {
      kgProvenanceService: {
        getByEntity: async (entityId) => {
          try {
            return {
              success: true,
              data: fieldProvenanceRepo.getByEntity(entityId),
            };
          } catch (error) {
            return {
              success: false,
              error: error instanceof Error ? error.message : String(error),
            };
          }
        },
      },
    });
  } else {
    registerProvenanceHandlers(factory, {});
  }

  registerSyncConflictHandlerGroup(factory, services.db);

  registerPrivacyAndExportHandlers(factory, services);
}

/**
 * Register the Story 53.2 sync_conflicts Review Inbox handlers (list + resolve).
 * Extracted from registerIntegrationHandlers to keep it within the
 * max-lines-per-function limit after the Epic 53 + Epic 55 merge.
 */
function registerSyncConflictHandlerGroup(
  factory: IPCHandlerFactory,
  db: IDatabaseAccess | null
): void {
  const before = factory.getMetrics().totalHandlers;
  if (db) {
    const syncConflictRepo = new SyncConflictRepository(db);
    registerSyncConflictHandlers(factory, {
      syncConflictRepository: syncConflictRepo,
      conflictResolutionService: new ConflictResolutionService({
        conflictRepo: syncConflictRepo,
        statusRepo: new SyncStatusRepository(db),
        sourceRecordRepo: new ContactSourceRecordRepository(db),
        observationRepo: new ObservationRepository(db),
        db,
      }),
    });
  } else {
    registerSyncConflictHandlers(factory, {});
  }
  const count = factory.getMetrics().totalHandlers - before;
  logger.info(`  ✓ Sync conflict handlers: ${count} channels registered`);
}

/**
 * Register privacy, export, and merge field selection handlers
 */
function registerPrivacyAndExportHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  registerAndLog(
    'Privacy handlers',
    factory,
    registerPrivacyHandlers,
    services
  );
  // Export handlers receive the shared AuditLogService from privacy handlers
  registerAndLog(
    'Export handlers',
    factory,
    (f, s) => registerExportHandlers(f, s, getSharedAuditLogService()),
    services
  );

  // Register merge field selection handlers with dependencies (Feature: 004)
  if (services.db) {
    const mergeFieldSelectionDeps: MergeFieldSelectionHandlerDependencies = {
      duplicateGroupRepo: new DuplicateGroupRepository(services.db),
      mergeFieldSelectionService: new MergeFieldSelectionService(),
    };
    registerAndLog(
      'Merge field selection handlers',
      factory,
      (f, s) =>
        registerMergeFieldSelectionHandlers(f, s, mergeFieldSelectionDeps),
      services
    );
  }
}

/**
 * Register all factory-based handlers
 */
function registerFactoryHandlers(
  factory: IPCHandlerFactory,
  services: Services
): number {
  logger.info('📦 Registering All IPC Handlers (Factory Pattern)');
  logger.info('-'.repeat(60));

  registerCoreHandlers(factory, services);
  registerIntelligenceHandlersGroup(factory, services);
  registerIntegrationHandlers(factory, services);

  registerAndLog('Chat handlers', factory, registerChatHandlers, services);

  registerAndLog(
    'Bulk Import handlers',
    factory,
    registerBulkImportHandlers,
    services
  );

  return factory.getMetrics().totalHandlers;
}

/**
 * Register all IPC handlers using the factory pattern
 * This replaces the legacy registerAllHandlers function
 */
export async function registerHandlersWithFactory(
  services: Services,
  mainWindow: BrowserWindow
): Promise<void> {
  const startTime = Date.now();

  // Initialize user session (create default user if needed)
  if (services.kgUserService) {
    await userSessionManager.initializeCurrentUser(services.kgUserService);
  }

  // Create factory instance with user session manager
  factory = new IPCHandlerFactory(userSessionManager);

  let factoryHandlerCount = 0;

  // Register all handlers using factory pattern
  try {
    factoryHandlerCount = registerFactoryHandlers(factory, services);

    // Story 44.1: LinkedIn tab handlers depend on the BrowserWindow,
    // so they live outside the standard `(factory, services)` signature.
    // The service is instantiated lazily here (one per main window) and
    // torn down by `shutdownHandlers`. We adapt the wider signature to
    // `registerAndLog`'s `(factory, services)` callback shape — same
    // pattern as the post-368383cf cleanup that retired the manual
    // before/after handler-count diffs.
    linkedInTabBrowserService ??= new LinkedInTabBrowserService();
    const linkedInTabService = linkedInTabBrowserService;
    // Story 44.3 — build the observation + transaction deps inline. The
    // Services aggregate doesn't carry these directly; we construct
    // them from the shared `db` handle. apply-diff's handler is the
    // first IPC caller of ObservationRepository.
    const linkedInTabObservationRepo = services.db
      ? new ObservationRepository(services.db)
      : null;
    const linkedInTabTransactionManager = services.db
      ? new TransactionManager(services.db)
      : null;
    registerAndLog(
      'LinkedIn tab handlers',
      factory,
      (f, s) =>
        registerLinkedInTabHandlers(f, linkedInTabService, mainWindow, {
          kgEntityService: s.kgEntityService,
          contactHydrationService: s.contactHydrationService ?? null,
          // Story 44.3 deps — the same EntityServiceFacade satisfies
          // both the read-only EntityLookupLike (resolver) and the
          // wider EntityWriteServiceLike (apply-diff company create).
          kgEntityWriteService: s.kgEntityService,
          kgRelationshipService: s.kgRelationshipService,
          observationRepository: linkedInTabObservationRepo,
          transactionManager: linkedInTabTransactionManager,
          // P3 — LLM-assisted rich profile enrichment (kg:linkedin-tab:enrich).
          kgIntelligenceService: s.kgIntelligenceService ?? null,
        }),
      services
    );
    factoryHandlerCount = factory.getMetrics().totalHandlers;

    logger.info(`✅ All handlers: ${factoryHandlerCount} total registered`);
  } catch (error) {
    logger.error('❌ Failed to register handlers:', {
      message: (error as Error).message,
      stack: (error as Error).stack,
      error: error,
    });
    throw error;
  }

  const elapsed = Date.now() - startTime;
  logger.info(
    `IPC handler registration complete: ${factoryHandlerCount} handlers in ${elapsed}ms`
  );

  // Detailed metrics at debug level
  const metrics = factory.getMetrics();
  logger.debug('Factory Metrics:', {
    registeredChannels: metrics.registeredChannels,
    rateLimitedChannels: metrics.rateLimitedChannels,
  });
}

/**
 * Shutdown handler factory and cleanup
 */
export async function shutdownHandlers(): Promise<void> {
  if (linkedInTabBrowserService) {
    try {
      linkedInTabBrowserService.destroy();
    } catch (error) {
      logger.warn('Failed to destroy LinkedInTabBrowserService', {
        error: (error as Error).message,
      });
    }
    linkedInTabBrowserService = null;
  }
  if (factory) {
    factory.unregisterAll();
    factory = null;
  }
}

/**
 * Get handler metrics for monitoring
 */
export function getHandlerMetrics(): any {
  if (!factory) {
    return { error: 'Factory not initialized' };
  }
  return factory.getMetrics();
}

// Export factory for testing
export { factory };

/** No-op: all system handlers are now registered via the factory in systemHandlers.ts */
export function registerSystemHandlersOnly(): void {}
