/**
 * Main Handler Registration using Factory Pattern
 * Centralizes all IPC handler registration with validation and rate limiting
 */
import { BrowserWindow } from 'electron';
import { IPCHandlerFactory } from './ipcHandlerFactory';
import { Services } from '../../types/serviceManager';
import { logger } from '../../utils/logger';
import { userSessionManager } from '../../utils/userSessionManager';

// Import all handler modules
import { registerEntityHandlers } from './migrated/entityHandlers';
import { registerRelationHandlers } from './migrated/relationHandlers';
import { registerSearchHandlers } from './migrated/searchHandlers';
import { registerSettingsHandlers } from './migrated/settingsHandlers';

// Legacy handlers to be migrated
import { registerAnalyticsHandlers } from './analyticsHandlers';
import { registerLinkedInHandlers } from './linkedinHandlers';
import { registerGmailHandlers } from './gmailHandlers';
import { registerMacContactHandlers } from './macContactHandlers';
import { registerAiHandlers } from './aiHandlers';
// import { registerUpdateHandlers } from './updateHandlers'; // File removed

let factory: IPCHandlerFactory | null = null;

/**
 * Register all IPC handlers using the factory pattern
 * This replaces the legacy registerAllHandlers function
 */
export async function registerHandlersWithFactory(
  services: Services,
  window: BrowserWindow
): Promise<void> {
  logger.info('Registering IPC handlers with factory pattern...');
  const startTime = Date.now();

  // Initialize user session (create default user if needed)
  if (services.userService) {
    await userSessionManager.initializeCurrentUser(services.userService as any);
  }

  // Create factory instance with user session manager
  factory = new IPCHandlerFactory(userSessionManager);

  // Register migrated handlers using factory
  try {
    // Core KG handlers (migrated)
    registerEntityHandlers(factory, services);
    registerRelationHandlers(factory, services);
    registerSearchHandlers(factory, services);
    registerSettingsHandlers(factory, services);

    // TODO: Migrate these to factory pattern
    // registerWorkflowHandlers(factory, services);
    // registerUserHandlers(factory, services);
    // registerIntelligenceHandlers(factory, services);

    logger.info('Core KG handlers registered with factory');
  } catch (error) {
    logger.error('Failed to register core handlers:', error as Error);
    throw error;
  }

  // Register legacy handlers (to be migrated)
  try {
    await registerAnalyticsHandlers(services);
    await registerLinkedInHandlers(services);
    await registerGmailHandlers(services);
    await registerMacContactHandlers();
    await registerAiHandlers();
    // await registerUpdateHandlers(); // File removed

    logger.info('Legacy handlers registered (pending migration)');
  } catch (error) {
    logger.error('Failed to register legacy handlers:', error as Error);
    // Continue even if legacy handlers fail
  }

  const elapsed = Date.now() - startTime;
  logger.info(`All handlers registered in ${elapsed}ms`);

  // Log factory metrics
  const metrics = factory.getMetrics();
  logger.info('Handler factory metrics:', metrics);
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
