/**
 * Export IPC handlers
 * Handles all IPC requests related to data exports (CSV, PDF, etc.)
 */
import { IpcMain, BrowserWindow, dialog, app } from 'electron';
import { join } from 'path';
import { logger, logError } from '../../utils/logger';
import { ContactService } from '../../types/services';
import { Services } from '../../types/serviceManager';

interface ExportContactsOptions {
  format?: 'csv' | 'json' | 'vcf';
}

interface ExportContactDetailsOptions {
  contactId: string;
  format?: 'pdf' | 'html';
}

interface ExportResult {
  success: boolean;
  message?: string;
  data?: {
    filePath: string;
  };
}

// Extend the ContactService interface to include export methods
interface ContactServiceWithExport extends ContactService {
  exportContacts(filePath: string, format: string): Promise<void>;
  exportContactDetails(
    contactId: string,
    filePath: string,
    format: string
  ): Promise<void>;
}

/**
 * Register all export related IPC handlers
 * @param ipcMain - The Electron IPC main instance
 * @param services - The services container
 * @param mainWindow - The main application window
 * @returns Array of registered event names
 */
export function registerExportHandlers(
  ipcMain: IpcMain,
  services: Services | { contactService: ContactServiceWithExport },
  mainWindow: BrowserWindow
): string[] {
  const contactService = services.contactService as ContactServiceWithExport;
  const registeredEvents: string[] = [];

  if (!contactService) {
    logger.warn(
      'Contact service not available, skipping export handlers registration'
    );
    return registeredEvents;
  }

  // Export all contacts
  ipcMain.handle(
    'export-contacts',
    async (event, options: ExportContactsOptions = {}) => {
      try {
        const format = options.format || 'csv';

        // Ask user where to save the file
        const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
          title: 'Export Contacts',
          defaultPath: join(app.getPath('documents'), `contacts.${format}`),
          filters: [{ name: format.toUpperCase(), extensions: [format] }],
        });

        if (canceled || !filePath) {
          return {
            success: false,
            message: 'Export canceled by user',
          } as ExportResult;
        }

        // Execute the export
        await contactService.exportContacts(filePath, format);

        return { success: true, data: { filePath } } as ExportResult;
      } catch (error) {
        logError('Error exporting contacts:', error);
        return {
          success: false,
          message: error instanceof Error ? error.message : String(error),
        } as ExportResult;
      }
    }
  );
  registeredEvents.push('export-contacts');

  // Export single contact details
  ipcMain.handle(
    'export-contact-details',
    async (event, options: ExportContactDetailsOptions) => {
      try {
        const { contactId, format = 'pdf' } = options;

        if (!contactId) {
          throw new Error('Contact ID is required');
        }

        // Ask user where to save the file
        const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
          title: 'Export Contact Details',
          defaultPath: join(
            app.getPath('documents'),
            `contact_${contactId}.${format}`
          ),
          filters: [{ name: format.toUpperCase(), extensions: [format] }],
        });

        if (canceled || !filePath) {
          return {
            success: false,
            message: 'Export canceled by user',
          } as ExportResult;
        }

        // Execute the export
        await contactService.exportContactDetails(contactId, filePath, format);

        return { success: true, data: { filePath } } as ExportResult;
      } catch (error) {
        logError('Error exporting contact details:', error);
        return {
          success: false,
          message: error instanceof Error ? error.message : String(error),
        } as ExportResult;
      }
    }
  );
  registeredEvents.push('export-contact-details');

  logger.info('Export handlers registered successfully');
  return registeredEvents;
}
