/**
 * Note management IPC handlers - Factory Pattern Implementation
 * Handles all IPC requests related to notes using the standardized HandlerFactory
 */
import { IpcMain, IpcMainInvokeEvent } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { ServiceResult } from '../../types/services';
import { HandlerFactory, EntityConfig } from './HandlerFactory';

export const NOTE_EVENTS = {
  GET_BY_CONTACT_ID: 'get-notes-by-contact-id',
  SAVE: 'save-note',
  CREATE: 'note:create',
  UPDATE: 'note:update',
  DELETE: 'note:delete',
  GET_ALL: 'note:getAll',
  GET_BY_ID: 'note:getById'
};

interface NoteResponse<T> {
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

interface ExtendedNoteService {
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
const validateNoteCreate = (data: any): boolean => {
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
  
  return updateableFields.some(field => field in data);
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

  // Check if note service is available
  if (!services.noteService) {
    logger.warn('Note service not available, skipping note handlers');
    return registeredEvents;
  }

  const noteService = services.noteService as ExtendedNoteService;

  try {
    // Configuration for note entity
    const noteConfig: EntityConfig = {
      entityName: 'Note',
      eventPrefix: 'note',
      requiredCreateFields: ['contact_id', 'content'],
      validateCreate: validateNoteCreate,
      validateUpdate: validateNoteUpdate
    };

    // Create standard CRUD handlers
    const crudEvents = HandlerFactory.createCrudHandlers<Note>(
      ipcMain,
      noteService,
      noteConfig
    );
    registeredEvents.push(...crudEvents);

    // Create note-specific custom handlers

    // GET_BY_CONTACT_ID handler (legacy event name)
    const getByContactIdEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      NOTE_EVENTS.GET_BY_CONTACT_ID,
      (contactId: string) => {
        logger.debug('Getting notes by contact ID:', { contactId });
        return noteService.getByContactId(contactId);
      },
      {
        context: 'Note Handler',
        operation: 'Get Notes By Contact ID',
        requiredParams: ['contactId'],
        validateParams: (args) => {
          const [contactId] = args;
          return typeof contactId === 'string' && contactId.length > 0;
        }
      }
    );
    registeredEvents.push(getByContactIdEvent);

    // SAVE handler (for backwards compatibility)
    const saveEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      NOTE_EVENTS.SAVE,
      (noteData: Partial<Note>) => {
        logger.info('Saving note:', noteData);
        return noteService.save(noteData);
      },
      {
        context: 'Note Handler',
        operation: 'Save Note',
        requiredParams: ['noteData'],
        validateParams: (args) => {
          const [noteData] = args;
          return noteData && typeof noteData === 'object';
        }
      }
    );
    registeredEvents.push(saveEvent);

    logger.info('Note handlers registered successfully using factory pattern:', {
      totalEvents: registeredEvents.length,
      events: registeredEvents
    });

    return registeredEvents;

  } catch (error) {
    const err = error as Error;
    logger.error('Failed to register note handlers:', { 
      error: err.message, 
      stack: err.stack 
    });
    throw error;
  }
}

export default registerNoteHandlers;