/**
 * Contact Intelligence Handler
 * Handles duplicate detection, merging, and other intelligence operations
 */
import { IpcMain } from 'electron';
import { logger } from '../../../utils/logger';
import { Services } from '../../../types/serviceManager';
import { UnifiedHandlerFactory as HandlerFactory } from '../UnifiedHandlerFactory';
import { ExtendedContactService } from './types';

export const INTELLIGENCE_EVENTS = {
  FIND_DUPLICATES: 'contact:findDuplicates',
  SCAN_DUPLICATES: 'contact:scanDuplicates',
  GET_MERGE_PREVIEW: 'contact:getMergePreview',
  MERGE_DUPLICATE: 'contact:mergeDuplicate',
};

export function registerIntelligenceHandlers(
  ipcMain: IpcMain,
  services: Services
): string[] {
  const registeredEvents: string[] = [];
  const extendedContactService =
    services.contactService as ExtendedContactService;

  // FIND DUPLICATES handler
  const findDuplicatesEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    INTELLIGENCE_EVENTS.FIND_DUPLICATES,
    async (contactId?: string) => {
      logger.info('🔍 [HANDLER] Received findDuplicates request', {
        contactId,
        timestamp: new Date().toISOString(),
      });

      logger.info(
        '🚀 [HANDLER] Invoking ContactIntelligenceService.findDuplicates',
        { contactId }
      );
      const duplicates = await extendedContactService.findDuplicates(contactId);

      logger.info(
        '✅ [HANDLER] ContactIntelligenceService.findDuplicates completed',
        {
          duplicatesFound: duplicates.length,
          contactId,
        }
      );

      return duplicates;
    },
    {
      context: 'Contact Handler',
      operation: 'Find Duplicates',
    }
  );
  registeredEvents.push(findDuplicatesEvent);

  // SCAN DUPLICATES handler (full database scan)
  const scanDuplicatesEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    INTELLIGENCE_EVENTS.SCAN_DUPLICATES,
    async () => {
      logger.info(
        '🔄 [HANDLER] Received scanDuplicates request (full database scan)',
        {
          timestamp: new Date().toISOString(),
        }
      );

      logger.info(
        '🚀 [HANDLER] Invoking ContactIntelligenceService.findDuplicates for full scan'
      );
      const startTime = Date.now();
      const duplicates = await extendedContactService.findDuplicates();
      const endTime = Date.now();

      logger.info('✅ [HANDLER] Full duplicate scan completed', {
        duplicatesFound: duplicates.length,
        executionTimeMs: endTime - startTime,
        executionTimeSec: ((endTime - startTime) / 1000).toFixed(2),
      });

      return duplicates;
    },
    {
      context: 'Contact Handler',
      operation: 'Scan Duplicates',
    }
  );
  registeredEvents.push(scanDuplicatesEvent);

  // GET MERGE PREVIEW handler
  const getMergePreviewEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    INTELLIGENCE_EVENTS.GET_MERGE_PREVIEW,
    async (duplicateId: string) => {
      const mergeData = await extendedContactService.getMergePreview([
        duplicateId,
      ]);
      return mergeData;
    },
    {
      context: 'Contact Handler',
      operation: 'Get Merge Preview',
      requiredParams: ['duplicateId'],
    }
  );
  registeredEvents.push(getMergePreviewEvent);

  // MERGE DUPLICATE handler
  const mergeDuplicateEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    INTELLIGENCE_EVENTS.MERGE_DUPLICATE,
    async (data: { duplicateId: string; customMerge?: any }) => {
      const result = await extendedContactService.mergeDuplicateContacts(
        data.duplicateId,
        data.customMerge
      );
      return result;
    },
    {
      context: 'Contact Handler',
      operation: 'Merge Duplicate',
      requiredParams: ['data'],
    }
  );
  registeredEvents.push(mergeDuplicateEvent);

  return registeredEvents;
}
