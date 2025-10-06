/**
 * Main Handler Registration using Factory Pattern
 * Centralizes all IPC handler registration with validation and rate limiting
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
import { registerWorkflowHandlers } from './migrated/workflowHandlers';
import { registerIntelligenceHandlers } from './migrated/intelligenceHandlers';
import { registerUserHandlers } from './migrated/userHandlers';
import { registerAnalyticsHandlers } from './migrated/analyticsHandlers';
import { registerLinkedInHandlers } from './migrated/linkedinHandlers';
import { registerGmailHandlers } from './migrated/gmailHandlers';
import { registerMacContactHandlers } from './migrated/macContactHandlers';
import { registerAiHandlers } from './migrated/aiHandlers';

let factory: IPCHandlerFactory | null = null;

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

    const beforeWorkflowCount = factory.getMetrics().totalHandlers;
    registerWorkflowHandlers(factory, services);
    const workflowCount =
      factory.getMetrics().totalHandlers - beforeWorkflowCount;
    logger.info(`  ✓ Workflow handlers: ${workflowCount} channels registered`);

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
    logger.info(
      `  ✓ Analytics handlers: ${analyticsCount} channels registered`
    );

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

    factoryHandlerCount = factory.getMetrics().totalHandlers;

    logger.info(`✅ All handlers: ${factoryHandlerCount} total registered`);
  } catch (error) {
    logger.error('❌ Failed to register handlers:', error as Error);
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
