/**
 * Note management IPC handlers - Factory Pattern Implementation
 * Handles all IPC requests related to notes using the standardized HandlerFactory
 */
import { IpcMain, IpcMainInvokeEvent } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { ServiceResult } from '../../types/services';
import {
  UnifiedHandlerFactory as _HandlerFactory,
  EntityConfig as _EntityConfig,
} from './UnifiedHandlerFactory';

export const NOTE_EVENTS = {
  GET_BY_CONTACT_ID: 'get-notes-by-contact-id',
  SAVE: 'save-note',
  CREATE: 'note:create',
  UPDATE: 'note:update',
  DELETE: 'note:delete',
  GET_ALL: 'note:getAll',
  GET_BY_ID: 'note:getById',
};

interface _NoteResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

interface Note {
  id: string;
  contact_id: string;
  content: string;
  ai_summary?: string;
  created_at: string;
  updated_at?: string;
}

interface _ExtendedNoteService {
  create(data: Partial<Note>): Promise<ServiceResult<Note>>;
  update(id: string, data: Partial<Note>): Promise<ServiceResult<Note>>;
  delete(id: string): Promise<ServiceResult<boolean>>;
  getById(id: string): Promise<Note | null>;
  getAll(filters?: any): Promise<Note[]>;
  getByContactId(contactId: string): Promise<Note[]>;
  save(noteData: Partial<Note>): Promise<ServiceResult<Note>>;
}

/**
 * Note validation functions
 */
const _validateNoteCreate = (data: any): boolean => {
  if (!data || typeof data !== 'object') return false;

  // Require at least contact_id and content
  if (!data.contact_id || typeof data.contact_id !== 'string') return false;
  if (!data.content || typeof data.content !== 'string') return false;

  return true;
};

const validateNoteUpdate = (data: any): boolean => {
  if (!data || typeof data !== 'object') return false;

  // At least one field must be provided for update
  const updateableFields = ['contact_id', 'content', 'ai_summary'];

  return updateableFields.some((field) => field in data);
};

/**
 * Register all note-related IPC handlers using HandlerFactory pattern
 * @param ipcMain - The Electron IPC main instance
 * @param services - The services container
 * @returns Array of registered event names
 */
export function registerNoteHandlers(
  ipcMain: IpcMain,
  services: Services
): string[] {
  if (!ipcMain) {
    throw new Error('IPC Main is required');
  }

  const registeredEvents: string[] = [];

  // Basic handler for get-notes-by-contact-id using database service
  ipcMain.handle(
    NOTE_EVENTS.GET_BY_CONTACT_ID,
    async (event: IpcMainInvokeEvent, contactId: string) => {
      try {
        logger.debug('Getting notes for contact', { contactId });

        if (!contactId) {
          logger.warn('No contact ID provided for notes query');
          return [];
        }

        // Get notes from the notes table
        const databaseService = services.db;
        if (!databaseService) {
          logger.error('Database service not available');
          return [];
        }

        const notes = await databaseService.dbAll(
          'SELECT * FROM notes WHERE contact_id = ? ORDER BY created_at DESC',
          [contactId]
        );

        logger.debug('Notes retrieved', {
          contactId,
          count: notes?.length || 0,
        });
        return notes || [];
      } catch (error) {
        logger.error('Error getting notes by contact ID:', {
          error,
          contactId,
        });
        return [];
      }
    }
  );

  registeredEvents.push(NOTE_EVENTS.GET_BY_CONTACT_ID);
  logger.info('Note handlers registered (basic implementation)', {
    count: registeredEvents.length,
  });

  return registeredEvents;
}

export default registerNoteHandlers;
