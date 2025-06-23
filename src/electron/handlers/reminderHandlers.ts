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

  // Check if reminder service is available
  if (!services.reminderService) {
    logger.warn('Reminder service not available, skipping reminder handlers');
    return registeredEvents;
  }

  const reminderService = services.reminderService as ExtendedReminderService;

  try {
    // Configuration for reminder entity
    const reminderConfig: EntityConfig = {
      entityName: 'Reminder',
      eventPrefix: 'reminder',
      requiredCreateFields: ['contact_id', 'title', 'due_date'],
      validateCreate: validateReminderCreate,
      validateUpdate: validateReminderUpdate
    };

    // Create standard CRUD handlers
    const crudEvents = HandlerFactory.createCrudHandlers<Reminder>(
      ipcMain,
      reminderService,
      reminderConfig
    );
    registeredEvents.push(...crudEvents);

    // Create reminder-specific custom handlers

    // GET_UPCOMING handler
    const getUpcomingEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      REMINDER_EVENTS.GET_UPCOMING,
      (limit: number = 10) => {
        logger.debug('Getting upcoming reminders:', { limit });
        return reminderService.getUpcoming(limit);
      },
      {
        context: 'Reminder Handler',
        operation: 'Get Upcoming Reminders'
      }
    );
    registeredEvents.push(getUpcomingEvent);

    // GET_BY_CONTACT_ID handler
    const getByContactIdEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      REMINDER_EVENTS.GET_BY_CONTACT_ID,
      (contactId: string) => {
        logger.debug('Getting reminders by contact ID:', { contactId });
        return reminderService.getByContactId(contactId);
      },
      {
        context: 'Reminder Handler',
        operation: 'Get Reminders By Contact ID',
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
      REMINDER_EVENTS.SAVE,
      (reminderData: Partial<Reminder>) => {
        logger.info('Saving reminder:', reminderData);
        return reminderService.save(reminderData);
      },
      {
        context: 'Reminder Handler',
        operation: 'Save Reminder',
        requiredParams: ['reminderData'],
        validateParams: (args) => {
          const [reminderData] = args;
          return reminderData && typeof reminderData === 'object';
        }
      }
    );
    registeredEvents.push(saveEvent);

    logger.info('Reminder handlers registered successfully using factory pattern:', {
      totalEvents: registeredEvents.length,
      events: registeredEvents
    });

    return registeredEvents;

  } catch (error) {
    const err = error as Error;
    logger.error('Failed to register reminder handlers:', { 
      error: err.message, 
      stack: err.stack 
    });
    throw error;
  }
}

export default registerReminderHandlers;