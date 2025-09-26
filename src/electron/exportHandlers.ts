/**
 * Export IPC handlers
 * Handles all IPC requests related to data exports (CSV, PDF, etc.)
 */
import { logger } from '../utils/logger';
import * as path from 'path';
import { dialog, app, IpcMain, BrowserWindow } from 'electron';
import type { SaveDialogReturnValue } from 'electron';

interface Services {
  contactService?: {
    exportContacts: (_filePath: string, _format: string) => Promise<any>;
    exportContactDetails: (
      _contactId: string,
      _filePath: string,
      _format: string
    ) => Promise<any>;
  };
}

interface ExportRequest {
  format?: string;
}

interface ContactDetailsExportRequest {
  contactId: string;
  format?: string;
}

/**
 * Register all export related IPC handlers
 * @param ipcMain - The Electron IPC main instance
 * @param services - The services container
 * @param mainWindow - The main application window
 */
function registerExportHandlers(
  ipcMain: IpcMain,
  services: Services,
  mainWindow: BrowserWindow
): void {
  const { contactService } = services;

  if (contactService) {
    ipcMain.handle(
      'export-contacts',
      async (_event, { format = 'csv' }: ExportRequest = {}) => {
        try {
          // Ask user where to save the file

          const result = await dialog.showSaveDialog(
            mainWindow,
            {
              title: 'Export Contacts',
              defaultPath: path.join(
                app.getPath('documents'),
                `contacts.${format}`
              ),
              filters: [{ name: format.toUpperCase(), extensions: [format] }],
            }
          );

          if ((result as any).canceled || !(result as any).filePath) {

            return { success: false, message: 'Export canceled by user' };
          }

          // Execute the export
          await contactService.exportContacts((result as any).filePath, format);

          return { success: true, data: { filePath: (result as any).filePath } };

        } catch (error) {
          logger.error('Error exporting contacts:', { error });
          return { success: false, message: (error as Error).message };
        }
      }
    );

    ipcMain.handle(
      'export-contact-details',
      async (
        _event,
        { contactId, format = 'pdf' }: ContactDetailsExportRequest
      ) => {
        try {
          if (!contactId) {
            throw new Error('Contact ID is required');
          }

          // Ask user where to save the file

          const result = await dialog.showSaveDialog(
            mainWindow,
            {
              title: 'Export Contact Details',
              defaultPath: path.join(
                app.getPath('documents'),
                `contact_${contactId}.${format}`
              ),
              filters: [{ name: format.toUpperCase(), extensions: [format] }],
            }
          );

          if ((result as any).canceled || !(result as any).filePath) {
            return { success: false, message: 'Export canceled by user' };
          }

          // Execute the export
          await contactService.exportContactDetails(
            contactId,

            (result as any).filePath,
            format
          );

          return { success: true, data: { filePath: (result as any).filePath } };
        } catch (error) {
          logger.error('Error exporting contact details:', { error });
          return { success: false, message: (error as Error).message };
        }
      }
    );

    logger.info('Export handlers registered successfully');
  } else {
    logger.warn(
      'Contact service not available, skipping export handlers registration'
    );
  }
}

export { registerExportHandlers };
