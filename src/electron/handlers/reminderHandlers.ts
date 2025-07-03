/**
 * Reminder management IPC handlers - Factory Pattern Implementation
 * Handles all IPC requests related to reminders using the standardized HandlerFactory
 */
import { IpcMain, IpcMainInvokeEvent } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { ServiceResult } from '../../types/services';
import { HandlerFactory, EntityConfig } from './HandlerFactory';
import { ReminderService, Reminder } from '../../services/ReminderService';

export const REMINDER_EVENTS = {
  GET_UPCOMING: 'reminder:getUpcoming',
  GET_BY_ID: 'reminder:getById',
  GET_BY_CONTACT_ID: 'reminder:getByContactId',
  SAVE: 'reminder:save',
  DELETE: 'reminder:delete',
  CREATE: 'reminder:create',
  UPDATE: 'reminder:update',
  GET_ALL: 'reminder:getAll'
};

interface ReminderResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

interface ExtendedReminderService {
  create(data: Partial<Reminder>): Promise<ServiceResult<Reminder>>;
  update(id: string, data: Partial<Reminder>): Promise<ServiceResult<Reminder>>;
  delete(id: string): Promise<ServiceResult<boolean>>;
  getById(id: string): Promise<Reminder | null>;
  getAll(filters?: any): Promise<Reminder[]>;
  getUpcoming(limit?: number): Promise<Reminder[]>;
  getByContactId(contactId: string): Promise<Reminder[]>;
  save(reminderData: Partial<Reminder>): Promise<ServiceResult<Reminder>>;
}

/**
 * Reminder validation functions
 */
const validateReminderCreate = (data: any): boolean => {
  if (!data || typeof data !== 'object') return false;
  
  // Require at least contact_id, title, and due_date
  if (!data.contact_id || typeof data.contact_id !== 'string') return false;
  if (!data.remind_at || typeof data.remind_at !== 'number') return false;
  
  return true;
};

const validateReminderUpdate = (data: any): boolean => {
  if (!data || typeof data !== 'object') return false;
  
  // At least one field must be provided for update
  const updateableFields = [
    'contact_id', 'remind_at', 'note', 'completed'
  ];
  
  return updateableFields.some(field => field in data);
};

/**
 * Register all reminder-related IPC handlers using HandlerFactory pattern
 * @param ipcMain - The Electron IPC main instance
 * @param services - The services container
 * @returns Array of registered event names
 */
export function registerReminderHandlers(
  ipcMain: IpcMain,
  services: Services
): string[] {
  const registeredEvents: string[] = [];

  if (!services.db) {
    logger.error('Database service not available, skipping reminder handlers');
    return registeredEvents;
  }

  // Create reminder service instance
  const reminderService = new ReminderService(services.db);

  // Register getUpcoming handler
  ipcMain.handle(REMINDER_EVENTS.GET_UPCOMING, async (event: IpcMainInvokeEvent, limit?: number) => {
    try {
      logger.debug('Getting upcoming reminders', { limit });
      const reminders = await reminderService.getUpcoming(limit);
      return reminders;
    } catch (error) {
      logger.error('Failed to get upcoming reminders', { error });
      throw error;
    }
  });
  registeredEvents.push(REMINDER_EVENTS.GET_UPCOMING);

  // Register getById handler
  ipcMain.handle(REMINDER_EVENTS.GET_BY_ID, async (event: IpcMainInvokeEvent, id: string) => {
    try {
      logger.debug('Getting reminder by ID', { id });
      const reminder = await reminderService.getById(id);
      return reminder;
    } catch (error) {
      logger.error('Failed to get reminder by ID', { error, id });
      throw error;
    }
  });
  registeredEvents.push(REMINDER_EVENTS.GET_BY_ID);

  // Register getByContactId handler
  ipcMain.handle(REMINDER_EVENTS.GET_BY_CONTACT_ID, async (event: IpcMainInvokeEvent, contactId: string) => {
    try {
      logger.debug('Getting reminders by contact ID', { contactId });
      const reminders = await reminderService.getByContactId(contactId);
      return reminders;
    } catch (error) {
      logger.error('Failed to get reminders by contact ID', { error, contactId });
      throw error;
    }
  });
  registeredEvents.push(REMINDER_EVENTS.GET_BY_CONTACT_ID);

  // Register getAll handler
  ipcMain.handle(REMINDER_EVENTS.GET_ALL, async (event: IpcMainInvokeEvent, filters?: any) => {
    try {
      logger.debug('Getting all reminders', { filters });
      const reminders = await reminderService.getAll(filters);
      return reminders;
    } catch (error) {
      logger.error('Failed to get all reminders', { error });
      throw error;
    }
  });
  registeredEvents.push(REMINDER_EVENTS.GET_ALL);

  // Register create handler
  ipcMain.handle(REMINDER_EVENTS.CREATE, async (event: IpcMainInvokeEvent, data: any) => {
    try {
      if (!validateReminderCreate(data)) {
        throw new Error('Invalid reminder data for creation');
      }
      
      logger.debug('Creating reminder', { data });
      const result = await reminderService.create(data);
      return result;
    } catch (error) {
      logger.error('Failed to create reminder', { error, data });
      throw error;
    }
  });
  registeredEvents.push(REMINDER_EVENTS.CREATE);

  // Register update handler
  ipcMain.handle(REMINDER_EVENTS.UPDATE, async (event: IpcMainInvokeEvent, id: string, data: any) => {
    try {
      if (!validateReminderUpdate(data)) {
        throw new Error('Invalid reminder data for update');
      }
      
      logger.debug('Updating reminder', { id, data });
      const result = await reminderService.update(id, data);
      return result;
    } catch (error) {
      logger.error('Failed to update reminder', { error, id, data });
      throw error;
    }
  });
  registeredEvents.push(REMINDER_EVENTS.UPDATE);

  // Register save handler (create or update)
  ipcMain.handle(REMINDER_EVENTS.SAVE, async (event: IpcMainInvokeEvent, reminderData: any) => {
    try {
      logger.debug('Saving reminder', { reminderData });
      const result = await reminderService.save(reminderData);
      return result;
    } catch (error) {
      logger.error('Failed to save reminder', { error, reminderData });
      throw error;
    }
  });
  registeredEvents.push(REMINDER_EVENTS.SAVE);

  // Register delete handler
  ipcMain.handle(REMINDER_EVENTS.DELETE, async (event: IpcMainInvokeEvent, id: string) => {
    try {
      logger.debug('Deleting reminder', { id });
      const result = await reminderService.delete(id);
      return result;
    } catch (error) {
      logger.error('Failed to delete reminder', { error, id });
      throw error;
    }
  });
  registeredEvents.push(REMINDER_EVENTS.DELETE);

  logger.info('Reminder handlers registered successfully', { 
    events: registeredEvents 
  });

  return registeredEvents;
}

export default registerReminderHandlers;