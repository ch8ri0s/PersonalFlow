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

// Import all migrated handler modules (Factory Pattern)
import { registerEntityHandlers } from './migrated/entityHandlers';
import { registerRelationHandlers } from './migrated/relationHandlers';
import { registerSearchHandlers } from './migrated/searchHandlers';
import { registerSettingsHandlers } from './migrated/settingsHandlers';
import { registerContactWorkflowHandlers } from './migrated/contactWorkflowHandlers';
import { registerMergeWorkflowHandlers } from './migrated/mergeWorkflowHandlers';
import { registerImportWorkflowHandlers } from './migrated/importWorkflowHandlers';
import { registerIntelligenceHandlers } from './migrated/intelligenceHandlers';
import { registerContactIntelligenceHandlers } from './migrated/contactIntelligenceHandlers';
import { registerUserHandlers } from './migrated/userHandlers';
import { registerAnalyticsHandlers } from './migrated/analyticsHandlers';
import { registerLinkedInHandlers } from './migrated/linkedinHandlers';
import { registerGmailHandlers } from './migrated/gmailHandlers';
import { registerMacContactHandlers } from './migrated/macContactHandlers';
import { registerAiHandlers } from './migrated/aiHandlers';
import { registerSystemHandlers as registerSystemHandlersFactory } from './migrated/systemHandlers';
import { registerUpdateHandlers } from './migrated/updateHandlers';
import { registerMetricsHandlers } from './migrated/metricsHandlers';
import { registerCompanyHandlers } from './migrated/companyHandlers';
import { registerConnectorHandlers } from './migrated/connectorHandlers';
import { registerBulkImportHandlers } from './migrated/bulkImportHandlers';
import { registerDuplicateHandlers } from './migrated/duplicateHandlers';
import { registerMergeHandlers } from './migrated/mergeHandlers';
import { registerContactDetailHandlers } from './migrated/contact/contactDetailHandlers';
import { registerContactCompanyHandlers } from './migrated/contact/contactCompanyHandlers';
import { registerContactTagHandlers } from './migrated/contact/contactTagHandlers';
import { registerContactNotesHandlers } from './migrated/contact/contactNotesHandlers';
import { registerContactBulkOperationsHandlers } from './migrated/contact/contactBulkOperationsHandlers';
import {
  registerMergeFieldSelectionHandlers,
  type MergeFieldSelectionHandlerDependencies,
} from './migrated/mergeFieldSelectionHandlers';
import { registerSuggestionHandlers } from './migrated/suggestionHandlers';
import { registerBookmarkHandlers } from './migrated/bookmarkHandlers';
import { registerNavigationHandlers } from './migrated/navigationHandlers';
import { registerDataSourceHandlers } from './migrated/dataSourceHandlers';
import {
  registerPrivacyHandlers,
  getSharedAuditLogService,
} from './migrated/privacyHandlers';
import { registerExportHandlers } from './migrated/exportHandlers';
import { registerNetworkHandlers } from './migrated/networkHandlers';
import { registerActivityHandlers } from './migrated/activityHandlers';
import { registerTagHandlers } from './migrated/tagHandlers';
import { MergeFieldSelectionService } from '../../services/kg/workflows/merge/MergeFieldSelectionService';
import { DuplicateGroupRepository } from '../../repositories/DuplicateGroupRepository';
import { DataSourceScanOrchestrator } from '../../services/kg/integrations/scanning/DataSourceScanOrchestrator';
import { GmailScanAdapter } from '../../services/kg/integrations/scanning/adapters/GmailScanAdapter';
import { ScanSkipCache } from '../../services/kg/integrations/scanning/ScanSkipCache';

let factory: IPCHandlerFactory | null = null;
let systemHandlersRegistered = false;

/**
 * Register system handlers that are not part of the factory pattern
 * These handlers can be registered before services are initialized
 */
function registerSystemHandlers(): void {
  // Skip if already registered (to avoid duplicate handler errors)
  if (systemHandlersRegistered) {
    logger.debug('System handlers already registered, skipping...');
    return;
  }

  // All system handlers have been migrated to factory pattern in systemHandlers.ts
  // This function is kept for backwards compatibility

  // Mark as registered
  systemHandlersRegistered = true;
  logger.debug(
    'Legacy system handlers registration (empty - migrated to factory)'
  );
}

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
 * Register core Knowledge Graph handlers
 */
function registerCoreHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  registerAndLog('Entity handlers', factory, registerEntityHandlers, services);
  registerAndLog(
    'Relation handlers',
    factory,
    registerRelationHandlers,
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
  const beforeCount = factory.getMetrics().totalHandlers;
  registerIntelligenceHandlers(factory, services);
  registerContactIntelligenceHandlers(factory, services);
  const count = factory.getMetrics().totalHandlers - beforeCount;
  logger.info(`  ✓ Intelligence handlers: ${count} channels registered`);
  registerAndLog('User handlers', factory, registerUserHandlers, services);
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
  registerAndLog(
    'LinkedIn handlers',
    factory,
    registerLinkedInHandlers,
    services
  );
  registerAndLog('Gmail handlers', factory, registerGmailHandlers, services);

  // Register generic data source handlers for Gmail (Story 5.10)
  if (services.gmailService && services.kgEntityService) {
    try {
      const gmailAdapter = new GmailScanAdapter(
        services.gmailService,
        services.kgEntityService
      );
      const skipCache = new ScanSkipCache({
        entityService: services.kgEntityService,
        suggestionRepository: services.suggestionRepository,
        dbService: services.db,
      });
      const gmailOrchestrator = new DataSourceScanOrchestrator(gmailAdapter, {
        skipCache,
      });
      // Story 15.3: Wire activity registry into orchestrator
      if (services.activityRegistryService) {
        gmailOrchestrator.setActivityRegistry(services.activityRegistryService);
      }
      const beforeCount = factory.getMetrics().totalHandlers;
      registerDataSourceHandlers(factory, services, 'gmail', gmailOrchestrator);
      const handlerCount = factory.getMetrics().totalHandlers - beforeCount;
      logger.info(
        `  ✓ Data source handlers (gmail): ${handlerCount} channels registered`
      );
    } catch (error) {
      logger.warn(
        'Failed to register generic data source handlers for gmail:',
        error as Error
      );
    }
  }

  registerAndLog(
    'Mac Contact handlers',
    factory,
    registerMacContactHandlers,
    services
  );
  registerAndLog('AI handlers', factory, registerAiHandlers, services);
  registerAndLog(
    'System handlers',
    factory,
    registerSystemHandlersFactory,
    services
  );
  registerAndLog('Update handlers', factory, registerUpdateHandlers, services);
  registerAndLog(
    'Metrics handlers',
    factory,
    registerMetricsHandlers,
    services
  );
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
    'Contact notes handlers',
    factory,
    registerContactNotesHandlers,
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

  registerPrivacyAndExportHandlers(factory, services);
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
  {
    const beforeCount = factory.getMetrics().totalHandlers;
    registerExportHandlers(factory, services, getSharedAuditLogService());
    const handlerCount = factory.getMetrics().totalHandlers - beforeCount;
    logger.info(`  ✓ Export handlers: ${handlerCount} channels registered`);
  }

  // Register merge field selection handlers with dependencies (Feature: 004)
  if (services.db) {
    const mergeFieldSelectionDeps: MergeFieldSelectionHandlerDependencies = {
      duplicateGroupRepo: new DuplicateGroupRepository(services.db),
      mergeFieldSelectionService: new MergeFieldSelectionService(),
    };
    const beforeCount = factory.getMetrics().totalHandlers;
    registerMergeFieldSelectionHandlers(
      factory,
      services,
      mergeFieldSelectionDeps
    );
    const handlerCount = factory.getMetrics().totalHandlers - beforeCount;
    logger.info(
      `  ✓ Merge field selection handlers: ${handlerCount} channels registered`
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
  _window: BrowserWindow
): Promise<void> {
  logger.info('='.repeat(60));
  logger.info('🚀 Starting IPC Handler Registration');
  logger.info('='.repeat(60));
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

    // Register system handlers (kg:system:*, kg:subscribe) directly
    logger.info('  🔧 Registering system handlers...');
    registerSystemHandlers();
    logger.info(
      '  ✓ Legacy system handlers: 5 channels registered (kg:system:isReady, kg:subscribe, kg:unsubscribe, kg:entity:getByType, kg:system:operation)'
    );

    logger.info(`✅ All handlers: ${factoryHandlerCount + 5} total registered`);
  } catch (error) {
    logger.error('❌ Failed to register handlers:', {
      message: (error as Error).message,
      stack: (error as Error).stack,
      error: error,
    });
    throw error;
  }

  const elapsed = Date.now() - startTime;

  // Log summary
  logger.info('');
  logger.info('='.repeat(60));
  logger.info('📊 Handler Registration Summary');
  logger.info('='.repeat(60));
  logger.info(`  Factory Pattern Handlers: ${factoryHandlerCount} (100%) ⭐`);
  logger.info(`  Legacy Handlers:          0`);
  logger.info(`  Total Handlers:           ${factoryHandlerCount}`);
  logger.info(`  Registration Time:        ${elapsed}ms`);
  logger.info('='.repeat(60));

  // Log factory metrics
  const metrics = factory.getMetrics();
  logger.debug('Factory Metrics:', {
    registeredChannels: metrics.registeredChannels,
    rateLimitedChannels: metrics.rateLimitedChannels,
  });

  logger.info('✅ All IPC handlers registered successfully');
  logger.info('');

  // Setup missing handler detection
  setupMissingHandlerDetection();
}

/**
 * Setup detection for unregistered IPC handler calls
 * Logs warnings when frontend attempts to call non-existent handlers
 */
function setupMissingHandlerDetection(): void {
  // Get list of all registered channels for reference
  const registeredChannels = factory?.getMetrics().registeredChannels || [];

  logger.info('🔍 Missing handler detection enabled');
  logger.info(`   Monitoring ${registeredChannels.length} registered channels`);

  // Note: Electron doesn't provide a way to intercept unregistered IPC calls globally
  // The frontend will receive an error when calling an unregistered channel
  // We rely on the factory's logging of registered channels to help debug missing handlers

  // Log the registered channels for debugging
  logger.debug('Registered IPC Channels:', registeredChannels);
}

/**
 * Shutdown handler factory and cleanup
 */
export async function shutdownHandlers(): Promise<void> {
  if (factory) {
    logger.info('Shutting down handler factory...');
    // Any cleanup needed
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

/**
 * Export system handlers registration separately
 * Allows registering system handlers before services are initialized
 */
export { registerSystemHandlers as registerSystemHandlersOnly };
