/**
 * Note management IPC handlers
 * Handles all IPC requests related to notes
 */
import { IpcMain, IpcMainInvokeEvent } from 'electron';
import { logger } from '../../utils/logger';
import { ContactService } from '../../types/services';

export const NOTE_EVENTS = {
  GET_BY_CONTACT_ID: 'get-notes-by-contact-id',
  SAVE: 'save-note',
};

interface NoteResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
}

/**
 * Register all note-related IPC handlers
 * @param ipcMain - The Electron IPC main instance
 * @param contactService - The contact service instance that manages notes
 * @returns Array of registered event names
 */
export function registerNoteHandlers(
  ipcMain: IpcMain,
  contactService: ContactService
): string[] {
  if (!ipcMain) {
    throw new Error('ipcMain is required');
  }
  if (!contactService) {
    throw new Error('contactService is required');
  }

  const registeredEvents: string[] = [];

  try {
    // Get notes by contact ID
    ipcMain.handle(
      NOTE_EVENTS.GET_BY_CONTACT_ID,
      async (
        event: IpcMainInvokeEvent,
        contactId: string
      ): Promise<NoteResponse<any[]>> => {
        try {
          if (!contactId) {
            throw new Error('Contact ID is required');
          }

          logger.info(`Fetching notes for contact: ${contactId}`);

          // For now, return an empty successful response
          // In a real implementation, this would call contactService.getNotesByContactId(contactId)
          return {
            success: true,
            data: [],
          };
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error('Error fetching notes by contact ID:', error);
          return {
            success: false,
            message: `Failed to fetch notes: ${error.message}`,
            data: [],
          };
        }
      }
    );
    registeredEvents.push(NOTE_EVENTS.GET_BY_CONTACT_ID);

    // Save note (create or update)
    ipcMain.handle(
      NOTE_EVENTS.SAVE,
      async (
        event: IpcMainInvokeEvent,
        noteData: Record<string, any>
      ): Promise<NoteResponse<any>> => {
        try {
          if (!noteData) {
            throw new Error('Note data is required');
          }

          const isUpdate = !!noteData.id;
          logger.info(`${isUpdate ? 'Updating' : 'Creating'} note:`, noteData);

          // For now, return a successful response with dummy data
          // In a real implementation, this would call contactService.saveNote(noteData)
          return {
            success: true,
            data: {
              id: noteData.id || 'new-note-id',
              ...noteData,
              updated_at: new Date().toISOString(),
            },
          };
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error('Error saving note:', error);
          return {
            success: false,
            message: `Failed to save note: ${error.message}`,
          };
        }
      }
    );
    registeredEvents.push(NOTE_EVENTS.SAVE);

    return registeredEvents;
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    logger.error('Error setting up note handlers:', error);

    // Clean up any registered handlers
    for (const eventName of registeredEvents) {
      try {
        ipcMain.removeHandler(eventName);
        logger.info(`Removed handler for event: ${eventName}`);
      } catch (cleanupErr) {
        const cleanupError =
          cleanupErr instanceof Error
            ? cleanupErr
            : new Error(String(cleanupErr));
        logger.error(`Error removing handler for ${eventName}:`, cleanupError);
      }
    }

    throw error;
  }
}
