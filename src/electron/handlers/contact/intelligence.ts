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

export const INTELLIGENCE_EVENTS = {
  FIND_DUPLICATES: 'contact:findDuplicates',
  SCAN_DUPLICATES: 'contact:scanDuplicates',
  GET_MERGE_PREVIEW: 'contact:getMergePreview',
  MERGE_DUPLICATE: ContactEvents.mergeDuplicate,
};

export function registerIntelligenceHandlers(
  ipcMain: IpcMain,
  services: Services
): string[] {
  const registered: string[] = [];
  const extendedContactService =
    services.contactService as ExtendedContactService;

  // MERGE DUPLICATE (contract event) -> call existing mergeDuplicateContacts
  const mergeEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    INTELLIGENCE_EVENTS.MERGE_DUPLICATE,
    async (payload: { duplicateId: string; customMerge?: any }) => {
      const { duplicateId, customMerge } = payload || ({} as any);
      if (!duplicateId) {
        throw new Error('required parameters');
      }
      // For now call mergeDuplicateContacts with single duplicate against itself (or primary in payload in future)
      // Assuming service resolves merge into canonical contact
      return extendedContactService.mergeDuplicateContacts(duplicateId, []);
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
