/**
 * Reminder management IPC handlers - Factory Pattern Implementation
 * Handles all IPC requests related to reminders using the standardized HandlerFactory
 */
import { IpcMain, IpcMainInvokeEvent } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { ServiceResult } from '../../types/services';
import { HandlerFactory, EntityConfig } from './HandlerFactory';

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

interface Reminder {
  id: string;
  contact_id: string;
  title: string;
  description?: string;
  due_date: string;
  completed: boolean;
  created_at: string;
  updated_at?: string;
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
  if (!data.title || typeof data.title !== 'string') return false;
  if (!data.due_date || typeof data.due_date !== 'string') return false;
  
  return true;
};

const validateReminderUpdate = (data: any): boolean => {
  if (!data || typeof data !== 'object') return false;
  
  // At least one field must be provided for update
  const updateableFields = [
    'contact_id', 'title', 'description', 'due_date', 'completed'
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

  // Reminder service is not implemented yet - return early
  logger.warn('Reminder service not implemented, skipping reminder handlers');
  return registeredEvents;
}

export default registerReminderHandlers;