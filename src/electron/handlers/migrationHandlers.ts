/**
 * IPC Handlers for Database Migrations
 *
 * Provides IPC handlers for migration-related operations
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';

/**
 * Register migration-related IPC handlers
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

  // Run pending migrations
  ipcMain.handle('migration:up', async () => {
    try {
      logger.info('IPC: Running migrations');
      await db.runMigrations();
      logger.info('IPC: Migrations completed successfully');
      return true;
    } catch (error) {
      logger.error('IPC: Error running migrations', error);
      throw error;
    }
  });
  registeredEvents.push('migration:up');

  // Revert last migration
  ipcMain.handle('migration:down', async () => {
    try {
      logger.info('IPC: Reverting last migration');
      await db.revertLastMigration();
      logger.info('IPC: Last migration reverted successfully');
      return true;
    } catch (error) {
      logger.error('IPC: Error reverting migration', error);
      throw error;
    }
  });
  registeredEvents.push('migration:down');

  // Create a new migration
  ipcMain.handle('migration:create', async (_, name: string) => {
    try {
      if (!name || typeof name !== 'string') {
        throw new Error('Migration name is required');
      }

      logger.info(`IPC: Creating migration: ${name}`);
      const path = db.createMigration(name);
      logger.info(`IPC: Migration created at: ${path}`);
      return path;
    } catch (error) {
      logger.error('IPC: Error creating migration', error);
      throw error;
    }
  });
  registeredEvents.push('migration:create');

  // Get pending migrations
  ipcMain.handle('migration:pending', async () => {
    try {
      logger.info('IPC: Getting pending migrations');
      const pending = await db.getPendingMigrations();
      logger.info(`IPC: Found ${pending.length} pending migrations`);
      return pending;
    } catch (error) {
      logger.error('IPC: Error getting pending migrations', error);
      throw error;
    }
  });
  registeredEvents.push('migration:pending');

  // Get executed migrations
  ipcMain.handle('migration:executed', async () => {
    try {
      logger.info('IPC: Getting executed migrations');
      const executed = await db.getExecutedMigrations();
      logger.info(`IPC: Found ${executed.length} executed migrations`);
      return executed;
    } catch (error) {
      logger.error('IPC: Error getting executed migrations', error);
      throw error;
    }
  });
  registeredEvents.push('migration:executed');

  logger.info('Migration IPC handlers registered');
  return registeredEvents;
}
