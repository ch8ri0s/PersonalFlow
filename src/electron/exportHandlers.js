/**
 * Export IPC handlers
 * Handles all IPC requests related to data exports (CSV, PDF, etc.)
 */
const logger = require('../../utils/logger');
const path = require('path');
const { dialog, app } = require('electron');

/**
 * Register all export related IPC handlers
 * @param {Electron.IpcMain} ipcMain - The Electron IPC main instance
 * @param {Object} services - The services container
 * @param {BrowserWindow} mainWindow - The main application window
 */
function registerExportHandlers(ipcMain, services, mainWindow) {
  const { contactService } = services;

  if (contactService) {
    ipcMain.handle(
      'export-contacts',
      async (event, { format = 'csv' } = {}) => {
        try {
          // Ask user where to save the file
          const { canceled, filePath } = await dialog.showSaveDialog(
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

          if (canceled || !filePath) {
            return { success: false, message: 'Export canceled by user' };
          }

          // Execute the export
          const result = await contactService.exportContacts(filePath, format);

          return { success: true, data: { filePath } };
        } catch (error) {
          logger.error('Error exporting contacts:', error);
          return { success: false, message: error.message };
        }
      }
    );

    ipcMain.handle(
      'export-contact-details',
      async (event, { contactId, format = 'pdf' }) => {
        try {
          if (!contactId) {
            throw new Error('Contact ID is required');
          }

          // Ask user where to save the file
          const { canceled, filePath } = await dialog.showSaveDialog(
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

          if (canceled || !filePath) {
            return { success: false, message: 'Export canceled by user' };
          }

          // Execute the export
          const result = await contactService.exportContactDetails(
            contactId,
            filePath,
            format
          );

          return { success: true, data: { filePath } };
        } catch (error) {
          logger.error('Error exporting contact details:', error);
          return { success: false, message: error.message };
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

module.exports = {
  registerExportHandlers,
};
