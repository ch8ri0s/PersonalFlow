/**
 * Reminder management IPC handlers
 * Handles all IPC requests related to reminders
 */
import { IpcMain, IpcMainInvokeEvent } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { ServiceResult } from '../../types/services';

export const REMINDER_EVENTS = {
  GET_UPCOMING: 'reminder:getUpcoming',
  GET_BY_ID: 'reminder:getById',
  GET_BY_CONTACT_ID: 'reminder:getByContactId',
  SAVE: 'reminder:save',
  DELETE: 'reminder:delete',
};

interface ReminderResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

/**
 * Register all reminder-related IPC handlers
 * @param ipcMain - The Electron IPC main instance
 * @param services - The services container
 * @returns Array of registered event names
 */
export function registerReminderHandlers(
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
    // Get upcoming reminders
    ipcMain.handle(
      REMINDER_EVENTS.GET_UPCOMING,
      async (
        event: IpcMainInvokeEvent
      ): Promise<any[]> => {
        try {
          logger.info('Fetching upcoming reminders');

          // For now, return an empty array
          // In a real implementation, this would call contactService.getUpcomingReminders()
          return [];
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error('Error fetching upcoming reminders:', { error: error.message });
          return [];
        }
      }
    );
    registeredEvents.push(REMINDER_EVENTS.GET_UPCOMING);

    // Get reminder by ID
    ipcMain.handle(
      REMINDER_EVENTS.GET_BY_ID,
      async (
        event: IpcMainInvokeEvent,
        id: string
      ): Promise<any | null> => {
        try {
          if (!id) {
            throw new Error('Reminder ID is required');
          }

          logger.info(`Fetching reminder by ID: ${id}`);

          // For now, return null (not found)
          // In a real implementation, this would call contactService.getReminderById(id)
          return null;
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error('Error fetching reminder by ID:', { error: error.message });
          return null;
        }
      }
    );
    registeredEvents.push(REMINDER_EVENTS.GET_BY_ID);

    // Get reminders by contact ID
    ipcMain.handle(
      REMINDER_EVENTS.GET_BY_CONTACT_ID,
      async (
        event: IpcMainInvokeEvent,
        contactId: string
      ): Promise<any[]> => {
        try {
          if (!contactId) {
            throw new Error('Contact ID is required');
          }

          logger.info(`Fetching reminders for contact: ${contactId}`);

          // For now, return an empty array
          // In a real implementation, this would call contactService.getRemindersByContactId(contactId)
          return [];
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error('Error fetching reminders by contact ID:', { error: error.message });
          return [];
        }
      }
    );
    registeredEvents.push(REMINDER_EVENTS.GET_BY_CONTACT_ID);

    // Save reminder (create or update)
    ipcMain.handle(
      REMINDER_EVENTS.SAVE,
      async (
        event: IpcMainInvokeEvent,
        reminderData: Record<string, any>
      ): Promise<ServiceResult<any>> => {
        try {
          if (!reminderData) {
            throw new Error('Reminder data is required');
          }

          const isUpdate = !!reminderData.id;
          logger.info(
            `${isUpdate ? 'Updating' : 'Creating'} reminder:`,
            reminderData
          );

          // For now, return a successful response with dummy data
          // In a real implementation, this would call contactService.saveReminder(reminderData)
          return {
            success: true,
            data: {
              id: reminderData.id || 'new-reminder-id',
              ...reminderData,
              updated_at: new Date().toISOString(),
            },
          };
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error('Error saving reminder:', error);
          return {
            success: false,
            message: `Failed to save reminder: ${error.message}`,
            data: null,
          };
        }
      }
    );
    registeredEvents.push(REMINDER_EVENTS.SAVE);

    // Delete reminder
    ipcMain.handle(
      REMINDER_EVENTS.DELETE,
      async (
        event: IpcMainInvokeEvent,
        reminderId: string
      ): Promise<ServiceResult<boolean>> => {
        try {
          if (!reminderId) {
            throw new Error('Reminder ID is required');
          }

          logger.info(`Deleting reminder: ${reminderId}`);

          // For now, return a successful response
          // In a real implementation, this would call contactService.deleteReminder(reminderId)
          return {
            success: true,
            data: true,
          };
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error('Error deleting reminder:', error);
          return {
            success: false,
            message: `Failed to delete reminder: ${error.message}`,
            data: false,
          };
        }
      }
    );
    registeredEvents.push(REMINDER_EVENTS.DELETE);

    return registeredEvents;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Error registering reminder handlers:', { error: errorMessage });
    throw error;
  }
}
