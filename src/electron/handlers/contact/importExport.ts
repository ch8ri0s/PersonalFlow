/**
 * Contact Import/Export Handler
 * Handles import and export operations for contacts
 */
import { IpcMain } from 'electron';
import { logger } from '../../../utils/logger';
import { Services } from '../../../types/serviceManager';
import { UnifiedHandlerFactory as HandlerFactory } from '../UnifiedHandlerFactory';
import { validateFileUpload } from '../../../utils/validation';
import { rateLimiterManager } from '../../../utils/rateLimiter';
import { withCsvImportRateLimit } from '../middlewares/sharedMiddlewares';
import { ExtendedContactService } from './types';
import { ContactFilter } from '../../../types/services';
import { CONTACT_EVENT_PREFIX } from '../../../contracts/contacts';

export const IMPORT_EXPORT_EVENTS = {
  IMPORT: `${CONTACT_EVENT_PREFIX}:import`,
  EXPORT: `${CONTACT_EVENT_PREFIX}:export`,
};

export function registerImportExportHandlers(
  ipcMain: IpcMain,
  services: Services
): string[] {
  const registeredEvents: string[] = [];
  const extendedContactService =
    services.contactService as ExtendedContactService;

  // IMPORT handler
  const importEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    IMPORT_EXPORT_EVENTS.IMPORT,
    withCsvImportRateLimit(
      async (importData: {
        filePath: string;
        fileType: string;
        options?: any;
      }) => {
        // Apply rate limiting for import operations
        const rateLimitResult = rateLimiterManager.checkLimit('csv_import', {
          userId: 'default',
        });

        if (!rateLimitResult.allowed) {
          throw new Error(
            `Import rate limit exceeded. Please wait ${Math.ceil((rateLimitResult.retryAfter || 900) / 60)} minutes before importing again.`
          );
        }

        const { filePath, fileType, options } = importData;

        if (!filePath || !fileType) {
          rateLimiterManager.recordResult(
            'csv_import',
            { userId: 'default' },
            false
          );
          throw new Error('File path and type are required for import');
        }

        // Enhanced file validation
        try {
          const fs = require('fs');
          const path = require('path');

          const fileStats = await fs.promises.stat(filePath);
          const fileValidation = validateFileUpload({
            name: path.basename(filePath),
            size: fileStats.size,
            type: fileType,
          });

          if (!fileValidation.isValid) {
            rateLimiterManager.recordResult(
              'csv_import',
              { userId: 'default' },
              false
            );
            throw new Error(
              `File validation failed: ${fileValidation.errors.join('; ')}`
            );
          }

          logger.info('File validation passed for import:', {
            fileName: path.basename(filePath),
            fileSize: fileStats.size,
            fileType: fileType,
            isSecure: fileValidation.fileInfo?.isSecure,
          });
        } catch (_fileError) {
          rateLimiterManager.recordResult(
            'csv_import',
            { userId: 'default' },
            false
          );
          throw new Error('Failed to validate import file');
        }

        try {
          // Process the import with rate limiting
          const result = await extendedContactService.import(
            filePath,
            fileType,
            options
          );
          rateLimiterManager.recordResult(
            'csv_import',
            { userId: 'default' },
            result.success
          );

          logger.info('Contact import completed:', {
            success: result.success,
            filePath: filePath,
            recordsImported: result.data?.importedCount || 0,
          });

          return result;
        } catch (error) {
          rateLimiterManager.recordResult(
            'csv_import',
            { userId: 'default' },
            false
          );
          throw error;
        }
      }
    ),
    {
      context: 'Contact Handler',
      operation: 'Import Contacts',
      requiredParams: ['importData'],
    }
  );
  registeredEvents.push(importEvent);

  // EXPORT handler
  const exportEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    IMPORT_EXPORT_EVENTS.EXPORT,
    (filters?: ContactFilter, format: string = 'json') => {
      logger.info('Exporting contacts', { filters, format });
      return extendedContactService.getAll(filters);
    },
    {
      context: 'Contact Handler',
      operation: 'Export Contacts',
    }
  );
  registeredEvents.push(exportEvent);

  return registeredEvents;
}
