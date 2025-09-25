/**
 * Export IPC handlers
 * Handles all IPC requests related to data exports (CSV, PDF, etc.) using HandlerFactory pattern
 */
import { IpcMain, BrowserWindow, dialog, app } from 'electron';
import type { SaveDialogReturnValue } from 'electron';
import { join } from 'path';
import { logger } from '../../utils/logger';
import { ContactService, ServiceResult } from '../../types/services';
import { Services } from '../../types/serviceManager';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import { z } from 'zod';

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
  exportContacts(
    filePath: string,
    format: string
  ): Promise<ServiceResult<void>>;
  exportContactDetails(
    contactId: string,
    filePath: string,
    format: string
  ): Promise<ServiceResult<void>>;
}

/**
 * Export service wrapper for HandlerFactory
 */
class ExportServiceWrapper {
  constructor(
    private contactService: ContactServiceWithExport,
    private mainWindow: BrowserWindow
  ) {}

  async exportContacts(
    options: ExportContactsOptions = {}
  ): Promise<ExportResult> {
    const format = options.format || 'csv';

    // Ask user where to save the file
    const result = (await dialog.showSaveDialog(this.mainWindow, {
      title: 'Export Contacts',
      defaultPath: join(app.getPath('documents'), `contacts.${format}`),
      filters: [{ name: format.toUpperCase(), extensions: [format] }],
    })) as unknown as { canceled: boolean; filePath?: string };

    if (result.canceled || !result.filePath) {

      return {
        success: false,
        message: 'Export canceled by user',
      } as ExportResult;
    }

    // Execute the export
    await this.contactService.exportContacts(result.filePath, format);

    return {
      success: true,
      data: { filePath: result.filePath },
    } as ExportResult;

  }

  async exportContactDetails(
    options: ExportContactDetailsOptions
  ): Promise<ExportResult> {
    const { contactId, format = 'pdf' } = options;

    if (!contactId) {
      throw new Error('Contact ID is required');
    }

    // Ask user where to save the file
    const result = (await dialog.showSaveDialog(this.mainWindow, {
      title: 'Export Contact Details',
      defaultPath: join(
        app.getPath('documents'),
        `contact_${contactId}.${format}`
      ),
      filters: [{ name: format.toUpperCase(), extensions: [format] }],
    })) as unknown as { canceled: boolean; filePath?: string };

    if (result.canceled || !result.filePath) {

      return {
        success: false,
        message: 'Export canceled by user',
      } as ExportResult;
    }

    // Execute the export
    await this.contactService.exportContactDetails(
      contactId,
      result.filePath,
      format
    );

    return {
      success: true,
      data: { filePath: result.filePath },
    } as ExportResult;

  }
}

/**
 * Register all export related IPC handlers using HandlerFactory pattern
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

  const wrapper = new ExportServiceWrapper(contactService, mainWindow);

  // Zod schemas for payloads
  const exportContactsOptionsSchema = z
    .object({
      format: z.enum(['csv', 'json', 'vcf']).optional(),
    })
    .partial();

  const exportContactDetailsOptionsSchema = z.object({
    contactId: z.string().min(1),
    format: z.enum(['pdf', 'html']).optional(),
  });

  // Export all contacts
  const exportContactsEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'export-contacts',
    (options: ExportContactsOptions) => wrapper.exportContacts(options),
    {
      context: 'Export Handler',
      operation: 'Export Contacts',
      schema: exportContactsOptionsSchema,
    }
  );
  registeredEvents.push(exportContactsEvent);

  // Export single contact details
  const exportContactDetailsEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'export-contact-details',
    (options: ExportContactDetailsOptions) =>
      wrapper.exportContactDetails(options),
    {
      context: 'Export Handler',
      operation: 'Export Contact Details',
      requiredParams: ['options'],
      schema: exportContactDetailsOptionsSchema,
    }
  );
  registeredEvents.push(exportContactDetailsEvent);

  logger.info('Export handlers registered successfully using HandlerFactory:', {
    events: registeredEvents,
  });
  return registeredEvents;
}
