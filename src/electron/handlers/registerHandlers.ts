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
import { userSessionManager } from '../../utils/userSessionManager';
import { handlerRepo } from './handlerRepoAccess';
import {
  registerAndLog,
  registerMacosExtensionHandlers,
  registerEmailTagAndProvenanceHandlers,
  registerSyncConflictHandlerGroup,
  registerTimelineHandlerGroup,
  registerPrivacyAndExportHandlers,
  registerSensitivityHandlerGroup,
} from './registerHandlerGroups';
import { registerRecordsHandlerGroup } from './registerRecordsHandlerGroup';

import { registerEntityHandlers } from './migrated/entityHandlers';
import { registerRelationHandlers } from './migrated/relationHandlers';
import { registerRelationInferenceHandlers } from './migrated/relationInferenceHandlers';
import { registerSearchHandlers } from './migrated/searchHandlers';
import { registerSettingsHandlers } from './migrated/settingsHandlers';
import { registerAgentSkillHandlers } from './migrated/agentSkillHandlers';
import { registerAssistantRegistrationHandlers } from './migrated/assistantRegistrationHandlers';
import { registerAssistantConnectHandlers } from './migrated/assistantConnectHandlers';
import { registerContactWorkflowHandlers } from './migrated/contactWorkflowHandlers';
import { registerMergeWorkflowHandlers } from './migrated/mergeWorkflowHandlers';
import { registerImportWorkflowHandlers } from './migrated/importWorkflowHandlers';
import { registerIntelligenceHandlers } from './migrated/intelligenceHandlers';
import { registerContactIntelligenceHandlers } from './migrated/contactIntelligenceHandlers';
import { registerRelationshipHandlers } from './migrated/relationshipHandlers';
import { registerUserHandlers } from './migrated/userHandlers';
import { registerAnalyticsHandlers } from './migrated/analyticsHandlers';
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
import { registerSuggestionHandlers } from './migrated/suggestionHandlers';
import { registerBookmarkHandlers } from './migrated/bookmarkHandlers';
import { registerNavigationHandlers } from './migrated/navigationHandlers';
import { registerNetworkHandlers } from './migrated/networkHandlers';
import { registerActivityHandlers } from './migrated/activityHandlers';
import { registerTagHandlers } from './migrated/tagHandlers';
import { registerTaskHandlers } from './migrated/taskHandlers';
import { createTaskService } from '../../services/kg/tasks/createTaskService';
import { notifyTaskWrite } from '../taskReminders';
import { registerChatHandlers } from './migrated/chatHandlers';
import { registerLinkedInTabHandlers } from './migrated/linkedinTabHandlers';
import { LinkedInTabBrowserService } from '../services/linkedinTabBrowserService';
import { isHiddenSource } from '../../shared/hiddenSources';
import { ObservationRepository } from '../../repositories/ObservationRepository';
import { TransactionManager } from '../../services/kg/TransactionManager';
import { FieldProvenanceRepository } from '../../repositories/FieldProvenanceRepository';
import { FieldPinRepository } from '../../repositories/FieldPinRepository';
import { ContactSourceRecordRepository } from '../../repositories/ContactSourceRecordRepository';
import { SurvivorshipService } from '../../services/kg/workflows/survivorship/SurvivorshipService';

let factory: IPCHandlerFactory | null = null;
let linkedInTabBrowserService: LinkedInTabBrowserService | null = null;

function registerCoreHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  const sharedObservationRepo = handlerRepo(
    services,
    (rm) => rm.getObservationRepository(),
    (db) => new ObservationRepository(db)
  );
  const sharedContactSourceRecordRepo = handlerRepo(
    services,
    (rm) => rm.getContactSourceRecordRepository(),
    (db) => new ContactSourceRecordRepository(db)
  );
  const sharedFieldProvenanceRepo = handlerRepo(
    services,
    (rm) => rm.getFieldProvenanceRepository(),
    (db) => new FieldProvenanceRepository(db)
  );
  const sharedSurvivorshipService = services.db
    ? new SurvivorshipService()
    : null;
  const sharedFieldPinRepo = handlerRepo(
    services,
    (rm) => rm.getFieldPinRepository(),
    (db) => new FieldPinRepository(db)
  );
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
    'Agent skill handlers',
    factory,
    (f) => registerAgentSkillHandlers(f),
    services
  );
  registerAndLog(
    'Assistant registration handlers',
    factory,
    registerAssistantRegistrationHandlers,
    services
  );
  registerAndLog(
    'Assistant connect handlers',
    factory,
    (f, s) => registerAssistantConnectHandlers(f, s),
    services
  );
  registerAndLog(
    'Contact workflow handlers',
    factory,
    (f, s) =>
      registerContactWorkflowHandlers(f, {
        ...s,
        contactSourceRecordRepository: sharedContactSourceRecordRepo,
        fieldProvenanceRepository: sharedFieldProvenanceRepo,
        survivorshipService: sharedSurvivorshipService,
        fieldPinRepository: sharedFieldPinRepo,
      }),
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
  registerAndLog(
    'Relationship handlers',
    factory,
    registerRelationshipHandlers,
    services
  );
}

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
    (f, s) =>
      registerDuplicateHandlers(f, {
        duplicatesFacade: s.duplicatesFacade,
        kgEntityService: s.kgEntityService,
        db: s.db,
        fieldPinRepository: handlerRepo(
          s,
          (rm) => rm.getFieldPinRepository(),
          (db) => new FieldPinRepository(db)
        ),
      }),
    services
  );
  registerAndLog('Merge handlers', factory, registerMergeHandlers, services);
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
  registerAndLog(
    'Task handlers',
    factory,
    (f, s) =>
      registerTaskHandlers(f, {
        taskService: createTaskService(s),
        graphChangePort: s.graphChangePort,
        onTasksChanged: notifyTaskWrite,
      }),
    services
  );
  registerMacosExtensionHandlers(factory, services);
  registerEmailTagAndProvenanceHandlers(factory, services);
  registerSyncConflictHandlerGroup(factory, services);
  registerRecordsHandlerGroup(factory, services);
  registerTimelineHandlerGroup(factory, services);
  registerPrivacyAndExportHandlers(factory, services);
  registerSensitivityHandlerGroup(factory, services);
}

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
 * AD-31 (Story 89.1): the embedded LinkedIn tab is a hidden source — no
 * browser view and no kg:linkedin-tab:* channels while it is hidden.
 */
function registerLinkedInTabGroup(
  factory: IPCHandlerFactory,
  services: Services,
  mainWindow: BrowserWindow
): void {
  if (isHiddenSource('linkedin')) return;
  linkedInTabBrowserService ??= new LinkedInTabBrowserService();
  const linkedInTabService = linkedInTabBrowserService;
  const linkedInTabObservationRepo = handlerRepo(
    services,
    (rm) => rm.getObservationRepository(),
    (db) => new ObservationRepository(db)
  );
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
        kgEntityWriteService: s.kgEntityService,
        kgRelationshipService: s.kgRelationshipService,
        observationRepository: linkedInTabObservationRepo,
        transactionManager: linkedInTabTransactionManager,
        kgIntelligenceService: s.kgIntelligenceService ?? null,
      }),
    services
  );
}

export async function registerHandlersWithFactory(
  services: Services,
  mainWindow: BrowserWindow
): Promise<void> {
  const startTime = Date.now();

  if (services.kgUserService) {
    await userSessionManager.initializeCurrentUser(services.kgUserService);
  }

  factory = new IPCHandlerFactory(userSessionManager);

  let factoryHandlerCount = 0;

  try {
    factoryHandlerCount = registerFactoryHandlers(factory, services);

    registerLinkedInTabGroup(factory, services, mainWindow);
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

  const metrics = factory.getMetrics();
  logger.debug('Factory Metrics:', {
    registeredChannels: metrics.registeredChannels,
    rateLimitedChannels: metrics.rateLimitedChannels,
  });
}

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

export function getHandlerMetrics(): any {
  if (!factory) {
    return { error: 'Factory not initialized' };
  }
  return factory.getMetrics();
}

export { factory };

export function registerSystemHandlersOnly(): void {}
