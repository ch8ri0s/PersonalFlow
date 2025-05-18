/**
 * Note management IPC handlers
 * Handles all IPC requests related to notes
 */
import { IpcMain, IpcMainInvokeEvent } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';

export const NOTE_EVENTS = {
  GET_BY_CONTACT_ID: 'get-notes-by-contact-id',
  SAVE: 'save-note',
};

interface NoteResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

/**
 * Register all note-related IPC handlers
 * @param ipcMain - The Electron IPC main instance
 * @param services - The services container
 * @returns Array of registered event names
 */
export function registerNoteHandlers(
  ipcMain: IpcMain,
  services: Services
): string[] {
  if (!ipcMain) {
    throw new Error('ipcMain is required');
  }
  if (!services.contactService) {
    throw new Error('contactService is required');
  }

  const contactService = services.contactService;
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
          // This would call contactService.getNotesByContactId(contactId) if implemented
          return {
            success: true,
            data: [],
          };
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error('Error fetching notes by contact ID:', { error: error.message });
          return {
            success: false,
            message: `Failed to fetch notes: ${error.message}`,
            data: [],
          };
        }
      }
    );
    registeredEvents.push(NOTE_EVENTS.GET_BY_CONTACT_ID);

    // Save note
    ipcMain.handle(
      NOTE_EVENTS.SAVE,
      async (
        event: IpcMainInvokeEvent,
        noteData: any
      ): Promise<NoteResponse<any>> => {
        try {
          if (!noteData) {
            throw new Error('Note data is required');
          }

          logger.info('Saving note:', { noteId: noteData.id });

          // For now, return a success response
          // This would call contactService.saveNote(noteData) if implemented
          return {
            success: true,
            data: noteData,
          };
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error('Error saving note:', { error: error.message });
          return {
            success: false,
            message: `Failed to save note: ${error.message}`,
            data: null,
          };
        }
      }
    );
    registeredEvents.push(NOTE_EVENTS.SAVE);

    return registeredEvents;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Error registering note handlers:', { error: errorMessage });
    throw error;
  }
}
