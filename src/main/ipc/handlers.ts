/**
 * IPC handlers for communication between renderer and main processes
 */
import { ipcMain, IpcMainInvokeEvent } from 'electron';
import { logger } from '../../utils/logger';
import * as channels from './channels';

// Types for the services that will be passed to the handlers
interface Services {
  db?: any;
  settingsService?: any;
  contactService?: any;
  userService?: any;
  organizationService?: any;
  companyTrackingService?: any;
  // Add other services as needed
}

/**
 * Register all IPC handlers with the main process
 * @param services - The service instances to use in the handlers
 * @returns Promise<boolean> - True if all handlers registered successfully
 */
export async function registerAllHandlers(
  services: Services,
  mainWindow: Electron.BrowserWindow
): Promise<boolean> {
  try {
    logger.info('Registering IPC handlers...');
    
    // Register system handlers
    registerSystemHandlers(services);
    
    // Register organization handlers
    if (services.organizationService) {
      registerOrganizationHandlers(services.organizationService);
    } else {
      logger.warn('Organization service not available, skipping organization handlers registration');
    }
    
    // Register contact handlers
    if (services.contactService) {
      registerContactHandlers(services.contactService);
    } else {
      logger.warn('Contact service not available, skipping contact handlers registration');
    }
    
    // Register company tracking handlers
    if (services.companyTrackingService) {
      registerCompanyTrackingHandlers(services.companyTrackingService);
    } else {
      logger.warn('Company tracking service not available, skipping company tracking handlers registration');
    }
    
    // Add other handler registrations as needed
    
    logger.info('All IPC handlers registered successfully');
    return true;
  } catch (error) {
    logger.error('Failed to register IPC handlers:', error);
    return false;
  }
}

/**
 * Register system-related IPC handlers
 */
function registerSystemHandlers(services: Services): void {
  ipcMain.handle(channels.GET_SETTINGS, async (event: IpcMainInvokeEvent, key: string) => {
    try {
      if (!services.settingsService) {
        throw new Error('Settings service not available');
      }
      return await services.settingsService.getSetting(key);
    } catch (error) {
      logger.error(`Error getting setting ${key}:`, error);
      throw error;
    }
  });
  
  ipcMain.handle(channels.SAVE_SETTINGS, async (event: IpcMainInvokeEvent, key: string, value: any) => {
    try {
      if (!services.settingsService) {
        throw new Error('Settings service not available');
      }
      return await services.settingsService.saveSetting(key, value);
    } catch (error) {
      logger.error(`Error saving setting ${key}:`, error);
      throw error;
    }
  });
  
  // Add other system handlers as needed
}

/**
 * Register organization-related IPC handlers
 */
function registerOrganizationHandlers(organizationService: any): void {
  // Handle organization creation
  ipcMain.handle(channels.ORG_CREATE, async (event: IpcMainInvokeEvent, organizationData: any) => {
    try {
      return await organizationService.createOrganization(organizationData);
    } catch (error) {
      logger.error('Error creating organization:', error);
      throw error;
    }
  });
  
  // Handle getting all organizations
  ipcMain.handle(channels.ORG_GET_ALL, async () => {
    try {
      return await organizationService.getAllOrganizations();
    } catch (error) {
      logger.error('Error getting all organizations:', error);
      throw error;
    }
  });
  
  // Add other organization handlers as needed
}

/**
 * Register contact-related IPC handlers
 */
function registerContactHandlers(contactService: any): void {
  // Handle contact creation
  ipcMain.handle(channels.CONTACT_CREATE, async (event: IpcMainInvokeEvent, contactData: any) => {
    try {
      return await contactService.createContact(contactData);
    } catch (error) {
      logger.error('Error creating contact:', error);
      throw error;
    }
  });
  
  // Handle getting all contacts
  ipcMain.handle(channels.CONTACT_GET_ALL, async () => {
    try {
      return await contactService.getAllContacts();
    } catch (error) {
      logger.error('Error getting all contacts:', error);
      throw error;
    }
  });
  
  // Add other contact handlers as needed
}

// Export for testing purposes
export const _test = {
  registerSystemHandlers,
  registerOrganizationHandlers,
  registerContactHandlers,
  registerCompanyTrackingHandlers
}; 
/**
 * Register company tracking IPC handlers
 */
function registerCompanyTrackingHandlers(companyTrackingService: any): void {
  // Handle processing all contacts for company tracking
  ipcMain.handle(channels.COMPANY_PROCESS_ALL_CONTACTS, async () => {
    try {
      return await companyTrackingService.processAllContacts();
    } catch (error) {
      logger.error('Error processing contacts for company tracking:', error);
      throw error;
    }
  });

  // Handle AI sector clustering
  ipcMain.handle(channels.COMPANY_CLUSTER_SECTORS, async () => {
    try {
      return await companyTrackingService.batchClusterSectors();
    } catch (error) {
      logger.error('Error clustering company sectors:', error);
      throw error;
    }
  });

  // Handle getting company statistics
  ipcMain.handle(channels.COMPANY_GET_STATS, async () => {
    try {
      const db = companyTrackingService.db;
      const totalCompanies = await db.dbGet('SELECT COUNT(*) as count FROM companies');
      const totalEmployments = await db.dbGet('SELECT COUNT(*) as count FROM people_companies');
      const sectorBreakdown = await db.dbAll(`
        SELECT industry, sector, COUNT(*) as count 
        FROM companies 
        WHERE industry IS NOT NULL AND industry != ''
        GROUP BY industry, sector
        ORDER BY industry, count DESC
      `);
      
      return {
        totalCompanies: totalCompanies.count,
        totalEmployments: totalEmployments.count,
        sectorBreakdown
      };
    } catch (error) {
      logger.error('Error getting company stats:', error);
      throw error;
    }
  });

  // Handle tracking company by domain
  ipcMain.handle(channels.COMPANY_TRACK_BY_DOMAIN, async (event: IpcMainInvokeEvent, email: string) => {
    try {
      return await companyTrackingService.trackByDomain(email);
    } catch (error) {
      logger.error('Error tracking company by domain:', error);
      throw error;
    }
  });

  // Handle getting contact company history
  ipcMain.handle(channels.COMPANY_GET_HISTORY, async (event: IpcMainInvokeEvent, contactId: string) => {
    try {
      return await companyTrackingService.getContactCompanyHistory(contactId);
    } catch (error) {
      logger.error('Error getting contact company history:', error);
      throw error;
    }
  });

  // Handle linking contact to company
  ipcMain.handle(channels.COMPANY_LINK_CONTACT, async (event: IpcMainInvokeEvent, data: any) => {
    try {
      return await companyTrackingService.linkContactToCompany(
        data.contactId,
        data.companyId,
        data.options
      );
    } catch (error) {
      logger.error('Error linking contact to company:', error);
      throw error;
    }
  });
}
