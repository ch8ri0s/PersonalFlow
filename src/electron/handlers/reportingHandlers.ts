/**
 * Reporting IPC handlers
 * Handles all IPC requests related to activity reporting and metrics
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { ReportingService } from '../../types/services';

interface ReportingDateRange {
  startDate?: string;
  endDate?: string;
}

interface ServiceResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
}

/**
 * Register all reporting related IPC handlers
 * @param ipcMain - The Electron IPC main instance
 * @param services - The services container
 */
export const registerReportingHandlers = (
  ipcMain: IpcMain,
  services: { reportingService?: ReportingService }
): string[] => {
  const { reportingService } = services;
  const registeredEvents: string[] = [];

  if (reportingService) {
    ipcMain.handle(
      'reporting:getContactActivity',
      async (event, { startDate, endDate }: ReportingDateRange = {}) => {
        try {
          const activity = await reportingService.getContactActivity(
            startDate,
            endDate
          );
          return { success: true, data: activity } as ServiceResponse<unknown>;
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error('Error getting contact activity:', {
            message: error.message,
          });
          return {
            success: false,
            message: error.message,
          } as ServiceResponse<unknown>;
        }
      }
    );
    registeredEvents.push('reporting:getContactActivity');

    ipcMain.handle(
      'reporting:getNotesActivity',
      async (event, { startDate, endDate }: ReportingDateRange = {}) => {
        try {
          const activity = await reportingService.getNotesActivity(
            startDate,
            endDate
          );
          return { success: true, data: activity } as ServiceResponse<unknown>;
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error('Error getting notes activity:', {
            message: error.message,
          });
          return {
            success: false,
            message: error.message,
          } as ServiceResponse<unknown>;
        }
      }
    );
    registeredEvents.push('reporting:getNotesActivity');

    ipcMain.handle(
      'reporting:getRemindersActivity',
      async (event, { startDate, endDate }: ReportingDateRange = {}) => {
        try {
          const activity = await reportingService.getRemindersActivity(
            startDate,
            endDate
          );
          return { success: true, data: activity } as ServiceResponse<unknown>;
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error('Error getting reminders activity:', {
            message: error.message,
          });
          return {
            success: false,
            message: error.message,
          } as ServiceResponse<unknown>;
        }
      }
    );
    registeredEvents.push('reporting:getRemindersActivity');

    ipcMain.handle('reporting:getDashboardMetrics', async (event) => {
      try {
        const metrics = await reportingService.getDashboardMetrics();
        return { success: true, data: metrics } as ServiceResponse<unknown>;
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        logger.error('Error getting dashboard metrics:', {
          message: error.message,
        });
        return {
          success: false,
          message: error.message,
        } as ServiceResponse<unknown>;
      }
    });
    registeredEvents.push('reporting:getDashboardMetrics');

    logger.info('Reporting handlers registered successfully');
  } else {
    logger.warn(
      'Reporting service not available, skipping reporting handlers registration'
    );
  }

  return registeredEvents;
};
