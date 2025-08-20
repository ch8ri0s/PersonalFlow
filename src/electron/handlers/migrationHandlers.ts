/**
 * IPC Handlers for Database Migrations
 *
 * Provides IPC handlers for migration-related operations using HandlerFactory pattern
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';

/**
 * Migration service wrapper for HandlerFactory
 */
class MigrationService {
  constructor(private db: any) {}

  async runMigrations(): Promise<boolean> {
    logger.info('IPC: Running migrations');
    await this.db.runMigrations();
    logger.info('IPC: Migrations completed successfully');
    return true;
  }

  async revertLastMigration(): Promise<{ success: boolean; error?: string }> {
    logger.info('IPC: Reverting last migration');
    await this.db.revertLastMigration();
    logger.info('IPC: Last migration reverted successfully');
    return { success: true };
  }

  async createMigration(name: string): Promise<string> {
    if (!name || typeof name !== 'string') {
      throw new Error('Migration name is required');
    }

    logger.info(`IPC: Creating migration: ${name}`);
    const path = this.db.createMigration(name);
    logger.info(`IPC: Migration created at: ${path}`);
    return path;
  }

  async getPendingMigrations(): Promise<any[]> {
    logger.info('IPC: Getting pending migrations');
    const pending = await this.db.getPendingMigrations();
    logger.info(`IPC: Found ${pending.length} pending migrations`);
    return pending;
  }

  async getExecutedMigrations(): Promise<any[]> {
    logger.info('IPC: Getting executed migrations');
    const executed = await this.db.getExecutedMigrations();
    logger.info(`IPC: Found ${executed.length} executed migrations`);
    return executed;
  }
}

/**
 * Register migration-related IPC handlers using HandlerFactory pattern
 *
 * @param ipcMain Electron's IPC main instance
 * @param services Service container
 */
export function registerMigrationHandlers(
  ipcMain: IpcMain,
  services: Services
): string[] {
  const { db } = services;
  const registeredEvents: string[] = [];

  if (!db) {
    logger.error(
      'Cannot register migration handlers: Database service not available'
    );
    return registeredEvents;
  }

  const migrationService = new MigrationService(db);

  // Register migration handlers using HandlerFactory
  const upEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'migration:up',
    () => migrationService.runMigrations(),
    {
      context: 'Migration Handler',
      operation: 'Run Migrations'
    }
  );
  registeredEvents.push(upEvent);

  const downEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'migration:down',
    () => migrationService.revertLastMigration(),
    {
      context: 'Migration Handler',
      operation: 'Revert Migration'
    }
  );
  registeredEvents.push(downEvent);

  const createEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'migration:create',
    (name: string) => migrationService.createMigration(name),
    {
      context: 'Migration Handler',
      operation: 'Create Migration',
      requiredParams: ['name'],
      validateParams: (args) => {
        const [name] = args;
        return typeof name === 'string' && name.trim().length > 0;
      }
    }
  );
  registeredEvents.push(createEvent);

  const pendingEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'migration:pending',
    () => migrationService.getPendingMigrations(),
    {
      context: 'Migration Handler',
      operation: 'Get Pending Migrations'
    }
  );
  registeredEvents.push(pendingEvent);

  const executedEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'migration:executed',
    () => migrationService.getExecutedMigrations(),
    {
      context: 'Migration Handler',
      operation: 'Get Executed Migrations'
    }
  );
  registeredEvents.push(executedEvent);

  logger.info('Migration handlers registered successfully using HandlerFactory:', {
    events: registeredEvents
  });

  return registeredEvents;
}