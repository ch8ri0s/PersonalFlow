/**
 * Reporting IPC handlers
 * Handles all IPC requests related to activity reporting and metrics using HandlerFactory pattern
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { ReportingService, ServiceResult } from '../../types/services';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import {
  createSuccessResult,
  createErrorResult,
  withServiceCall,
  IpcErrorCode,
} from '../../utils/ipcErrorHandler';

interface ReportingDateRange {
  startDate?: string;
  endDate?: string;
}

/**
 * Reporting service wrapper for HandlerFactory
 */
class ReportingServiceWrapper {
  constructor(private reportingService: ReportingService) {}

  async getContactActivity(options: ReportingDateRange = {}): Promise<ServiceResult<unknown>> {
    return withServiceCall(
      'ReportingService',
      this.reportingService,
      async () => {
        // Validate date range if provided
        if (options.startDate && typeof options.startDate !== 'string') {
          return createErrorResult(
            'Start date must be a string',
            IpcErrorCode.VALIDATION_ERROR,
            'Contact Activity Report'
          );
        }
        if (options.endDate && typeof options.endDate !== 'string') {
          return createErrorResult(
            'End date must be a string',
            IpcErrorCode.VALIDATION_ERROR,
            'Contact Activity Report'
          );
        }

        const activity = await this.reportingService.getContactActivity(
          options.startDate,
          options.endDate
        );
        return createSuccessResult(activity, 'Contact activity retrieved successfully');
      }
    );
  }

  async getNotesActivity(options: ReportingDateRange = {}): Promise<ServiceResult<unknown>> {
    return withServiceCall(
      'ReportingService',
      this.reportingService,
      async () => {
        // Validate date range if provided
        if (options.startDate && typeof options.startDate !== 'string') {
          return createErrorResult(
            'Start date must be a string',
            IpcErrorCode.VALIDATION_ERROR,
            'Notes Activity Report'
          );
        }
        if (options.endDate && typeof options.endDate !== 'string') {
          return createErrorResult(
            'End date must be a string',
            IpcErrorCode.VALIDATION_ERROR,
            'Notes Activity Report'
          );
        }

        const activity = await this.reportingService.getNotesActivity(
          options.startDate,
          options.endDate
        );
        return createSuccessResult(activity, 'Notes activity retrieved successfully');
      }
    );
  }

  async getRemindersActivity(options: ReportingDateRange = {}): Promise<ServiceResult<unknown>> {
    return withServiceCall(
      'ReportingService',
      this.reportingService,
      async () => {
        // Validate date range if provided
        if (options.startDate && typeof options.startDate !== 'string') {
          return createErrorResult(
            'Start date must be a string',
            IpcErrorCode.VALIDATION_ERROR,
            'Reminders Activity Report'
          );
        }
        if (options.endDate && typeof options.endDate !== 'string') {
          return createErrorResult(
            'End date must be a string',
            IpcErrorCode.VALIDATION_ERROR,
            'Reminders Activity Report'
          );
        }

        const activity = await this.reportingService.getRemindersActivity(
          options.startDate,
          options.endDate
        );
        return createSuccessResult(activity, 'Reminders activity retrieved successfully');
      }
    );
  }

  async getDashboardMetrics(): Promise<ServiceResult<unknown>> {
    return withServiceCall(
      'ReportingService',
      this.reportingService,
      async () => {
        const metrics = await this.reportingService.getDashboardMetrics();
        return createSuccessResult(metrics, 'Dashboard metrics retrieved successfully');
      }
    );
  }
}

/**
 * Register all reporting related IPC handlers using HandlerFactory pattern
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
    const wrapper = new ReportingServiceWrapper(reportingService);
    const getContactActivityEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'reporting:getContactActivity',
      (options: ReportingDateRange) => wrapper.getContactActivity(options),
      {
        context: 'Reporting Handler',
        operation: 'Get Contact Activity',
        validateParams: (args) => {
          const [options] = args;
          // Allow empty options or valid date range
          return !options || (typeof options === 'object' && 
            (!options.startDate || typeof options.startDate === 'string') &&
            (!options.endDate || typeof options.endDate === 'string'));
        }
      }
    );
    registeredEvents.push(getContactActivityEvent);

    const getNotesActivityEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'reporting:getNotesActivity',
      (options: ReportingDateRange) => wrapper.getNotesActivity(options),
      {
        context: 'Reporting Handler',
        operation: 'Get Notes Activity',
        validateParams: (args) => {
          const [options] = args;
          // Allow empty options or valid date range
          return !options || (typeof options === 'object' && 
            (!options.startDate || typeof options.startDate === 'string') &&
            (!options.endDate || typeof options.endDate === 'string'));
        }
      }
    );
    registeredEvents.push(getNotesActivityEvent);

    const getRemindersActivityEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'reporting:getRemindersActivity',
      (options: ReportingDateRange) => wrapper.getRemindersActivity(options),
      {
        context: 'Reporting Handler',
        operation: 'Get Reminders Activity',
        validateParams: (args) => {
          const [options] = args;
          // Allow empty options or valid date range
          return !options || (typeof options === 'object' && 
            (!options.startDate || typeof options.startDate === 'string') &&
            (!options.endDate || typeof options.endDate === 'string'));
        }
      }
    );
    registeredEvents.push(getRemindersActivityEvent);

    const getDashboardMetricsEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'reporting:getDashboardMetrics',
      () => wrapper.getDashboardMetrics(),
      {
        context: 'Reporting Handler',
        operation: 'Get Dashboard Metrics'
      }
    );
    registeredEvents.push(getDashboardMetricsEvent);

    logger.info('Reporting handlers registered successfully using HandlerFactory:', {
      events: registeredEvents
    });
  } else {
    logger.warn(
      'Reporting service not available, skipping reporting handlers registration'
    );
  }

  return registeredEvents;
};
