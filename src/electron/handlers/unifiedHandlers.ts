/**
 * Unified Handlers for PersonalFlow CRM
 * Single-user desktop app - no complex abstractions needed
 * Consolidates all 81+ handler files into one simple file (~200 lines)
 */
import { ipcMain, shell, BrowserWindow } from 'electron';
import { Services } from '../../types/serviceManager';
import { logger } from '../../utils/logger';

let mainWindow: BrowserWindow | null = null;

/**
 * Register all IPC handlers - replaces 81+ files with 23,672+ lines
 */
export function registerAllHandlers(services: Services, window: BrowserWindow): void {
  mainWindow = window;

  logger.info('Registering simplified unified handlers...');
  const startTime = Date.now();

  // Universal query handler - handles all CRUD operations through services
  ipcMain.handle('query', async (_, params: any) => {
    try {
      const { entity, operation, id, data, filters, searchTerm } = params;

      // Route to appropriate service based on entity type
      switch (entity) {
        case 'contact':
          return await handleContactOperations(services, operation, id, data, filters, searchTerm);
        case 'company':
          return await handleCompanyOperations(services, operation, id, data, filters, searchTerm);
        case 'note':
          // Notes are handled through contact service for now
          throw new Error('Note operations not implemented in simplified handlers');
        case 'user':
          return await handleUserOperations(services, operation, id, data);
        default:
          throw new Error(`Unknown entity type: ${entity}`);
      }
    } catch (error) {
      logger.error('Query handler error:', error as any);
      return { success: false, error: error instanceof Error ? error.message : 'Unknown error' } as any;
    }
  });

  // Settings handlers
  ipcMain.handle('settings:get', async () => {
    try {
      return (await services.settingsService?.getSettings()) || {};
    } catch (error) {
      logger.error('Settings get error:', error as any);
      return {};
    }
  });

  ipcMain.handle('settings:update', async (_, settings: any) => {
    try {
      return (await services.settingsService?.saveSettings(settings)) || false;
    } catch (error) {
      logger.error('Settings update error:', error as any);
      return false;
    }
  });

  // AI handlers
  ipcMain.handle('ai:generate', async (_, prompt: string, options: any = {}) => {
    try {
      return (await services.aiService?.generateText(prompt, options)) || { success: false, error: 'AI service not available' };
    } catch (error) {
      logger.error('AI generate error:', error as any);
      return { success: false, error: error instanceof Error ? error.message : 'AI generation failed' };
    }
  });

  // System handlers
  ipcMain.handle('system:info', async () => {
    try {
      return {
        version: process.env.npm_package_version || '1.0.0',
        platform: process.platform,
        isDev: process.env.NODE_ENV !== 'production'
      } as any;
    } catch (error) {
      logger.error('System info error:', error as any);
      return {};
    }
  });

  ipcMain.handle('system:openExternal', async (_, url: string) => {
    try {
      await shell.openExternal(url);
      return true;
    } catch (error) {
      logger.error('Open external error:', error as any);
      return false;
    }
  });

  const endTime = Date.now();
  logger.info(`Unified handlers registered in ${endTime - startTime}ms`);
}

/**
 * Handle all contact operations through ContactService
 */
async function handleContactOperations(
  services: Services,
  operation: string,
  id?: string,
  data?: any,
  filters?: any,
  searchTerm?: string
) {
  const contactService = services.contactService;
  if (!contactService) {
    throw new Error('Contact service not available');
  }

  switch (operation) {
    case 'getAll':
      return await contactService.getAll(filters);
    case 'getById':
      if (!id) throw new Error('ID required for getById operation');
      return await contactService.getById(id);
    case 'create':
      if (!data) throw new Error('Data required for create operation');
      return await contactService.create(data);
    case 'update':
      if (!id || !data) throw new Error('ID and data required for update operation');
      return await contactService.update(id, data);
    case 'delete':
      if (!id) throw new Error('ID required for delete operation');
      return await contactService.delete(id);
    case 'search':
      if (!searchTerm) throw new Error('Search term required for search operation');
      return await contactService.search(searchTerm);
    default:
      throw new Error(`Unknown contact operation: ${operation}`);
  }
}

/**
 * Handle all company operations through CompanyService
 */
async function handleCompanyOperations(
  services: Services,
  operation: string,
  id?: string,
  data?: any,
  filters?: any,
  searchTerm?: string
) {
  const companyService = services.companyService;
  if (!companyService) {
    throw new Error('Company service not available');
  }

  switch (operation) {
    case 'getAll':
      return await companyService.getAll(filters);
    case 'getById':
      if (!id) throw new Error('ID required for getById operation');
      return await companyService.getById(id);
    case 'create':
      if (!data) throw new Error('Data required for create operation');
      return await companyService.create(data);
    case 'update':
      if (!id || !data) throw new Error('ID and data required for update operation');
      return await companyService.update(id, data);
    case 'delete':
      if (!id) throw new Error('ID required for delete operation');
      return await companyService.delete(id);
    case 'search':
      if (!searchTerm) throw new Error('Search term required for search operation');
      return await companyService.search(searchTerm);
    default:
      throw new Error(`Unknown company operation: ${operation}`);
  }
}

// Note operations removed - simplified handlers don't need individual note operations
// Notes will be handled through the KG system or contact relationships

/**
 * Handle all user operations through UserService
 */
async function handleUserOperations(
  services: Services,
  operation: string,
  id?: string,
  data?: any
) {
  const userService = services.userService;
  if (!userService) {
    throw new Error('User service not available');
  }

  switch (operation) {
    case 'getCurrent':
      return await userService.getCurrentUser();
    case 'update':
      if (!data) throw new Error('Data required for update operation');
      return await userService.updateProfile(data);
    case 'getOnboarding':
      return await userService.getOnboardingStatus();
    case 'updateOnboarding':
      if (!data) throw new Error('Data required for updateOnboarding operation');
      return await userService.updateOnboardingStatus(data.step, data.completed);
    default:
      throw new Error(`Unknown user operation: ${operation}`);
  }
}

/**
 * Send event to renderer process
 */
export function sendToRenderer(channel: string, data: any): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, data);
  }
}

/**
 * Cleanup handlers on shutdown
 */
export function cleanupHandlers(): void {
  const channels = ['query', 'settings:get', 'settings:update', 'ai:generate', 'system:info', 'system:openExternal'];
  channels.forEach(channel => {
    ipcMain.removeHandler(channel);
  });
  logger.info('Unified handlers cleaned up');
}