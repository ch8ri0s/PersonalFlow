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
): void {
  const { databaseService } = services;

  if (!databaseService) {
    logger.error(
      'Cannot register migration handlers: Database service not available'
    );
    return;
  }

  // Run pending migrations
  ipcMain.handle('migration:up', async () => {
    try {
      logger.info('IPC: Running migrations');
      await databaseService.runMigrations();
      logger.info('IPC: Migrations completed successfully');
      return true;
    } catch (error) {
      logger.error('IPC: Error running migrations', error);
      throw error;
    }
  });

  // Revert last migration
  ipcMain.handle('migration:down', async () => {
    try {
      logger.info('IPC: Reverting last migration');
      await databaseService.revertLastMigration();
      logger.info('IPC: Last migration reverted successfully');
      return true;
    } catch (error) {
      logger.error('IPC: Error reverting migration', error);
      throw error;
    }
  });

  // Create a new migration
  ipcMain.handle('migration:create', async (_, name: string) => {
    try {
      if (!name || typeof name !== 'string') {
        throw new Error('Migration name is required');
      }

      logger.info(`IPC: Creating migration: ${name}`);
      const path = databaseService.createMigration(name);
      logger.info(`IPC: Migration created at: ${path}`);
      return path;
    } catch (error) {
      logger.error('IPC: Error creating migration', error);
      throw error;
    }
  });

  // Get pending migrations
  ipcMain.handle('migration:pending', async () => {
    try {
      logger.info('IPC: Getting pending migrations');
      const pending = await databaseService.getPendingMigrations();
      logger.info(`IPC: Found ${pending.length} pending migrations`);
      return pending;
    } catch (error) {
      logger.error('IPC: Error getting pending migrations', error);
      throw error;
    }
  });

  // Get executed migrations
  ipcMain.handle('migration:executed', async () => {
    try {
      logger.info('IPC: Getting executed migrations');
      const executed = await databaseService.getExecutedMigrations();
      logger.info(`IPC: Found ${executed.length} executed migrations`);
      return executed;
    } catch (error) {
      logger.error('IPC: Error getting executed migrations', error);
      throw error;
    }
  });

  logger.info('Migration IPC handlers registered');
}
