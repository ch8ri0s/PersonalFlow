/**
 * Reminder management IPC handlers - Factory Pattern Implementation
 * Handles all IPC requests related to reminders using the standardized HandlerFactory
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { UnifiedHandlerFactory as HandlerFactory, EntityConfig } from './UnifiedHandlerFactory';
import { Reminder } from '../../services/ReminderService';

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

/**
 * Reminder validation functions
 */
const validateReminderCreate = (data: any): boolean => {
  if (!data || typeof data !== 'object') return false;
  
  // Require at least contact_id and remind_at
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

  if (!services.reminderService) {
    logger.error('Reminder service not available, skipping reminder handlers');
    return registeredEvents;
  }

  // Use the reminder service from the services container
  const reminderService = services.reminderService;

  // Configuration for reminder entity
  const reminderConfig: EntityConfig = {
    entityName: 'Reminder',
    eventPrefix: 'reminder',
    requiredCreateFields: ['contact_id', 'remind_at'],
    validateCreate: validateReminderCreate,
    validateUpdate: validateReminderUpdate
  };

  // Register standard CRUD handlers using factory
  const crudEvents = HandlerFactory.createCrudHandlers(
    ipcMain,
    reminderService,
    reminderConfig
  );
  registeredEvents.push(...crudEvents);

  // Register custom handlers for reminder-specific operations
  
  // Get upcoming reminders handler
  const getUpcomingEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    REMINDER_EVENTS.GET_UPCOMING,
    (limit?: number) => reminderService.getUpcoming(limit),
    {
      context: 'Reminder Handler',
      operation: 'Get Upcoming Reminders'
    }
  );
  registeredEvents.push(getUpcomingEvent);

  // Get reminders by contact ID handler
  const getByContactIdEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    REMINDER_EVENTS.GET_BY_CONTACT_ID,
    (contactId: string) => reminderService.getByContactId(contactId),
    {
      context: 'Reminder Handler',
      operation: 'Get Reminders by Contact ID',
      requiredParams: ['contactId']
    }
  );
  registeredEvents.push(getByContactIdEvent);

  // Save handler (create or update)
  const saveEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    REMINDER_EVENTS.SAVE,
    (reminderData: Partial<Reminder>) => reminderService.save(reminderData),
    {
      context: 'Reminder Handler',
      operation: 'Save Reminder',
      requiredParams: ['reminderData'],
      validateParams: (args) => {
        const data = args[0];
        // For save, either validate as create or update
        if (data && typeof data === 'object' && 'id' in data) {
          return validateReminderUpdate(data);
        } else {
          return validateReminderCreate(data);
        }
      }
    }
  );
  registeredEvents.push(saveEvent);

  logger.info('Reminder handlers registered successfully', { 
    events: registeredEvents 
  });

  return registeredEvents;
}

export default registerReminderHandlers;