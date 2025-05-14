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
  
  // Add contact update handler
  ipcMain.handle(channels.CONTACT_UPDATE, async (event: IpcMainInvokeEvent, contactData: any) => {
    try {
      logger.info('Contact update request received with data:', contactData);
      
      // Extract ID from contactData
      const id = contactData.id;
      if (!id) {
        logger.error('Missing contact ID in update request');
        return { success: false, error: 'Contact ID is required', code: 400 };
      }
      
      // Handle format where contactData is wrapped in a contact property
      const dataToUpdate = contactData.contact || contactData;
      
      // Call the service if available
      if (contactService) {
        logger.info(`Calling contactService.update with id=${id}`);
        return await contactService.update(id, dataToUpdate);
      } else {
        // Fallback implementation using direct database access if contact service not available
        logger.info('Contact service not available, implementing direct update');
        
        if (!services.db) {
          logger.error('Database not available');
          return { success: false, error: 'Database service not available', code: 500 };
        }
        
        try {
          // Get the existing contact to ensure we don't lose data
          const existingContact = await services.db.get(
            'SELECT * FROM contacts WHERE id = ?', 
            [id]
          );
          
          if (!existingContact) {
            logger.error(`Contact with ID ${id} not found`);
            return { success: false, error: 'Contact not found', code: 404 };
          }
          
          // Merge existing data with updates
          const updatedContact = {
            ...existingContact,
            ...dataToUpdate,
            updated_at: Date.now() // Always update the timestamp
          };
          
          // Perform the update
          await services.db.run(
            `UPDATE contacts SET 
              first_name = ?, 
              last_name = ?, 
              email = ?, 
              phone = ?, 
              company = ?,
              job_title = ?,
              updated_at = ?
            WHERE id = ?`,
            [
              updatedContact.first_name,
              updatedContact.last_name,
              updatedContact.email || '',
              updatedContact.phone || '',
              updatedContact.company || '',
              updatedContact.job_title || '',
              updatedContact.updated_at,
              id
            ]
          );
          
          logger.info(`Contact ${id} updated successfully with direct DB access`);
          return { success: true, data: updatedContact };
        } catch (dbError) {
          logger.error('Database update error:', dbError);
          return { success: false, error: 'Database update failed', code: 500 };
        }
      }
    } catch (error) {
      logger.error('Error updating contact:', error);
      return { success: false, error: 'Internal server error', code: 500 };
    }
  });
}

// Export for testing purposes
export const _test = {
  registerSystemHandlers,
  registerOrganizationHandlers,
  registerContactHandlers
}; 