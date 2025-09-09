/**
 * Contact Intelligence Handler
 * Handles duplicate detection, merging, and other intelligence operations
 */
import { IpcMain } from 'electron';
import { logger } from '../../../utils/logger';
import { Services } from '../../../types/serviceManager';
import { UnifiedHandlerFactory as HandlerFactory } from '../UnifiedHandlerFactory';
import { ExtendedContactService } from './types';
import { ContactEvents } from '../../../contracts/contacts';
import ContactCreateOrchestrator from '../../../services/contact/ContactCreateOrchestrator';

export const INTELLIGENCE_EVENTS = {
  FIND_DUPLICATES: 'intelligence:findDuplicates',
  SCAN_DUPLICATES: 'contact:scanDuplicates',
  GET_MERGE_PREVIEW: 'contact:getMergePreview',
  MERGE_DUPLICATE: ContactEvents.mergeDuplicate,
  MERGE_DUPLICATES: 'intelligence:mergeDuplicates',
};

export function registerIntelligenceHandlers(
  ipcMain: IpcMain,
  services: Services
): string[] {
  const registered: string[] = [];
  const extendedContactService =
    services.contactService as ExtendedContactService;

  // FIND DUPLICATES - Use ContactIntelligenceService if available
  if (services.contactIntelligenceService) {
    const findDuplicatesEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      INTELLIGENCE_EVENTS.FIND_DUPLICATES,
      async (contactId?: string) => {
        logger.info('Finding duplicates via ContactIntelligenceService', { contactId });
        return await services.contactIntelligenceService!.findDuplicates(contactId);
      },
      {
        context: 'Contact Intelligence',
        operation: 'Find Duplicates',
      }
    );
    registered.push(findDuplicatesEvent);
  } else {
    logger.warn('ContactIntelligenceService not available, skipping findDuplicates handler');
  }

  // MERGE DUPLICATES - Use ContactIntelligenceService if available
  if (services.contactIntelligenceService) {
    const mergeDuplicatesEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      INTELLIGENCE_EVENTS.MERGE_DUPLICATES,
      async (duplicateId: string) => {
        if (!duplicateId) {
          throw new Error('duplicateId is required');
        }
        logger.info('Merging duplicate via ContactIntelligenceService', { duplicateId });
        return await services.contactIntelligenceService!.mergeDuplicate(duplicateId);
      },
      {
        context: 'Contact Intelligence',
        operation: 'Merge Duplicates',
        requiredParams: ['duplicateId'],
      }
    );
    registered.push(mergeDuplicatesEvent);
  } else {
    logger.warn('ContactIntelligenceService not available, skipping mergeDuplicates handler');
  }

  // MERGE DUPLICATE (legacy contract event) -> call existing mergeDuplicateContacts
  const mergeEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    INTELLIGENCE_EVENTS.MERGE_DUPLICATE,
    async (payload: { duplicateId: string; customMerge?: any }) => {
      const { duplicateId, customMerge } = payload || ({} as any);
      if (!duplicateId) {
        throw new Error('required parameters');
      }
      // Perform merge
      const result =
        await extendedContactService.mergeDuplicateContacts(duplicateId);
      // Trigger post-merge orchestration (profile + company enhancement)
      try {
        // The result is a custom object with mergedContact property, not a ServiceResult
        const mergeResult = result as { success: boolean; mergedContact?: any; deletedContactId?: string };
        if (mergeResult?.mergedContact) {
          void ContactCreateOrchestrator.runPostMerge(
            mergeResult.mergedContact,
            services
          );
        }
      } catch (e) {
        logger.debug('Post-merge orchestration failed (non-fatal):', {
          e: e instanceof Error ? e.message : String(e),
          duplicateId,
        });
      }
      return result;
    },
    {
      context: 'Contact Intelligence',
      operation: 'Merge Duplicate',
      requiredParams: ['duplicateId'],
    }
  );
  registered.push(mergeEvent);

  return registered;
}
