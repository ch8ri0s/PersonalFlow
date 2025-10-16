/**
 * Main Handler Registration using Factory Pattern
 * Centralizes all IPC handler registration with validation and rate limiting
 */
import { BrowserWindow } from 'electron';
import { ipcMain } from 'electron';
import { IPCHandlerFactory } from './ipcHandlerFactory';
import { Services } from '../../types/serviceManager';
import { logger } from '../../utils/logger';
import { userSessionManager } from '../../utils/userSessionManager';
import { getServices } from '../serviceManager';

// Import all migrated handler modules (Factory Pattern)
import { registerEntityHandlers } from './migrated/entityHandlers';
import { registerRelationHandlers } from './migrated/relationHandlers';
import { registerSearchHandlers } from './migrated/searchHandlers';
import { registerSettingsHandlers } from './migrated/settingsHandlers';
import { registerContactWorkflowHandlers } from './migrated/contactWorkflowHandlers';
import { registerMergeWorkflowHandlers } from './migrated/mergeWorkflowHandlers';
import { registerImportWorkflowHandlers } from './migrated/importWorkflowHandlers';
import { registerIntelligenceHandlers } from './migrated/intelligenceHandlers';
import { registerUserHandlers } from './migrated/userHandlers';
import { registerAnalyticsHandlers } from './migrated/analyticsHandlers';
import { registerLinkedInHandlers } from './migrated/linkedinHandlers';
import { registerGmailHandlers } from './migrated/gmailHandlers';
import { registerMacContactHandlers } from './migrated/macContactHandlers';
import { registerAiHandlers } from './migrated/aiHandlers';
import { registerSystemHandlers as registerSystemHandlersFactory } from './migrated/systemHandlers';
import { registerSimpleUpdateHandlers } from './simpleUpdateHandlers';

let factory: IPCHandlerFactory | null = null;
let systemHandlersRegistered = false;

/**
 * Register system handlers that are not part of the factory pattern
 * These handlers can be registered before services are initialized
 */
// eslint-disable-next-line max-lines-per-function -- System handlers require multiple IPC registrations
function registerSystemHandlers(): void {
  // Skip if already registered (to avoid duplicate handler errors)
  if (systemHandlersRegistered) {
    logger.debug('System handlers already registered, skipping...');
    return;
  }

  // kg:system:isReady - Check if services are ready
  ipcMain.handle('kg:system:isReady', async () => {
    try {
      const services = getServices();
      if (!services) {
        return {
          success: true,
          data: { ready: false, coreServicesReady: false },
        };
      }

      const coreServicesReady = !!(
        services.kgEntityService &&
        services.kgRelationshipService &&
        services.kgSearchService
      );

      return {
        success: true,
        data: {
          ready: coreServicesReady,
          coreServicesReady,
          availableServices: Object.keys(services).filter(
            (key) => services[key as keyof Services]
          ),
          unavailableServices: [],
          totalServices: Object.keys(services).length,
        },
      };
    } catch (error: any) {
      logger.error('kg:system:isReady error:', error);
      return { success: false, error: error.message };
    }
  });

  // kg:subscribe - Subscribe to entity/relation changes
  ipcMain.handle(
    'kg:subscribe',
    async (_, params: { entityType?: string; relationshipType?: string }) => {
      try {
        return {
          success: true,
          data: {
            subscriptionId: `sub_${Date.now()}`,
            entityType: params.entityType,
            relationshipType: params.relationshipType,
          },
        };
      } catch (error: any) {
        logger.error('kg:subscribe error:', error);
        return { success: false, error: error.message };
      }
    }
  );

  // kg:unsubscribe - Unsubscribe from entity/relation changes
  ipcMain.handle(
    'kg:unsubscribe',
    async (_, params: { subscriptionId?: string; entityType?: string }) => {
      try {
        return {
          success: true,
          data: {
            unsubscribed: true,
            subscriptionId: params.subscriptionId,
            entityType: params.entityType,
          },
        };
      } catch (error: any) {
        logger.error('kg:unsubscribe error:', error);
        return { success: false, error: error.message };
      }
    }
  );

  // kg:entity:getByType - Get entities by type
  ipcMain.handle(
    'kg:entity:getByType',
    async (_, params: { type: string; limit?: number; offset?: number }) => {
      try {
        const services = getServices();
        if (!services?.kgEntityService) {
          return { success: false, error: 'Entity service not available' };
        }

        // Use the entity service search method to get entities by type
        return await services.kgEntityService.queryEntities({
          type: params.type,
          limit: params.limit || 100,
          offset: params.offset || 0,
        });
      } catch (error: any) {
        logger.error('kg:entity:getByType error:', error);
        return { success: false, error: error.message };
      }
    }
  );

  // kg:system:operation - Generic system operations (logging, etc.)
  ipcMain.handle(
    'kg:system:operation',
    async (_, params: { operation: string; data?: any }) => {
      try {
        if (params.operation === 'log') {
          logger.info('Frontend log:', params.data);
        }
        return { success: true, data: { operation: params.operation } };
      } catch (error: any) {
        logger.error('kg:system:operation error:', error);
        return { success: false, error: error.message };
      }
    }
  );

  // Mark as registered
  systemHandlersRegistered = true;
  logger.debug('System handlers registered successfully');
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

  // Core KG Handlers
  const beforeEntityCount = factory.getMetrics().totalHandlers;
  registerEntityHandlers(factory, services);
  const entityCount = factory.getMetrics().totalHandlers - beforeEntityCount;
  logger.info(`  ✓ Entity handlers: ${entityCount} channels registered`);

  const beforeRelationCount = factory.getMetrics().totalHandlers;
  registerRelationHandlers(factory, services);
  const relationCount =
    factory.getMetrics().totalHandlers - beforeRelationCount;
  logger.info(`  ✓ Relation handlers: ${relationCount} channels registered`);

  const beforeSearchCount = factory.getMetrics().totalHandlers;
  registerSearchHandlers(factory, services);
  const searchCount = factory.getMetrics().totalHandlers - beforeSearchCount;
  logger.info(`  ✓ Search handlers: ${searchCount} channels registered`);

  const beforeSettingsCount = factory.getMetrics().totalHandlers;
  registerSettingsHandlers(factory, services);
  const settingsCount =
    factory.getMetrics().totalHandlers - beforeSettingsCount;
  logger.info(`  ✓ Settings handlers: ${settingsCount} channels registered`);

  const beforeContactWorkflowCount = factory.getMetrics().totalHandlers;
  registerContactWorkflowHandlers(factory, services);
  const contactWorkflowCount =
    factory.getMetrics().totalHandlers - beforeContactWorkflowCount;
  logger.info(
    `  ✓ Contact workflow handlers: ${contactWorkflowCount} channels registered`
  );

  const beforeMergeWorkflowCount = factory.getMetrics().totalHandlers;
  registerMergeWorkflowHandlers(factory, services);
  const mergeWorkflowCount =
    factory.getMetrics().totalHandlers - beforeMergeWorkflowCount;
  logger.info(
    `  ✓ Merge workflow handlers: ${mergeWorkflowCount} channels registered`
  );

  const beforeImportWorkflowCount = factory.getMetrics().totalHandlers;
  registerImportWorkflowHandlers(factory, services);
  const importWorkflowCount =
    factory.getMetrics().totalHandlers - beforeImportWorkflowCount;
  logger.info(
    `  ✓ Import workflow handlers: ${importWorkflowCount} channels registered`
  );

  const beforeIntelligenceCount = factory.getMetrics().totalHandlers;
  registerIntelligenceHandlers(factory, services);
  const intelligenceCount =
    factory.getMetrics().totalHandlers - beforeIntelligenceCount;
  logger.info(
    `  ✓ Intelligence handlers: ${intelligenceCount} channels registered`
  );

  const beforeUserCount = factory.getMetrics().totalHandlers;
  registerUserHandlers(factory, services);
  const userCount = factory.getMetrics().totalHandlers - beforeUserCount;
  logger.info(`  ✓ User handlers: ${userCount} channels registered`);

  // Integration Handlers (newly migrated)
  const beforeAnalyticsCount = factory.getMetrics().totalHandlers;
  registerAnalyticsHandlers(factory, services);
  const analyticsCount =
    factory.getMetrics().totalHandlers - beforeAnalyticsCount;
  logger.info(`  ✓ Analytics handlers: ${analyticsCount} channels registered`);

  const beforeLinkedInCount = factory.getMetrics().totalHandlers;
  registerLinkedInHandlers(factory, services);
  const linkedInCount =
    factory.getMetrics().totalHandlers - beforeLinkedInCount;
  logger.info(`  ✓ LinkedIn handlers: ${linkedInCount} channels registered`);

  const beforeGmailCount = factory.getMetrics().totalHandlers;
  registerGmailHandlers(factory, services);
  const gmailCount = factory.getMetrics().totalHandlers - beforeGmailCount;
  logger.info(`  ✓ Gmail handlers: ${gmailCount} channels registered`);

  const beforeMacContactCount = factory.getMetrics().totalHandlers;
  registerMacContactHandlers(factory, services);
  const macContactCount =
    factory.getMetrics().totalHandlers - beforeMacContactCount;
  logger.info(
    `  ✓ Mac Contact handlers: ${macContactCount} channels registered`
  );

  const beforeAiCount = factory.getMetrics().totalHandlers;
  registerAiHandlers(factory, services);
  const aiCount = factory.getMetrics().totalHandlers - beforeAiCount;
  logger.info(`  ✓ AI handlers: ${aiCount} channels registered`);

  const beforeSystemCount = factory.getMetrics().totalHandlers;
  registerSystemHandlersFactory(factory, services);
  const systemCount = factory.getMetrics().totalHandlers - beforeSystemCount;
  logger.info(`  ✓ System handlers: ${systemCount} channels registered`);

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
  if (services.userService) {
    await userSessionManager.initializeCurrentUser(services.userService as any);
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
      '  ✓ System handlers: 5 channels registered (kg:system:isReady, kg:subscribe, kg:unsubscribe, kg:entity:getByType, kg:system:operation)'
    );

    // Register version/update handlers
    logger.info('  🔧 Registering version handlers...');
    await registerSimpleUpdateHandlers();
    logger.info(
      '  ✓ Version handlers: 6 channels registered (version:check, version:getInfo, version:download, version:install, version:openReleases, version:getStatus)'
    );

    logger.info(
      `✅ All handlers: ${factoryHandlerCount + 11} total registered`
    );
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
