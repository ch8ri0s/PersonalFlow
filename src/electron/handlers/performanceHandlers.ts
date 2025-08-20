import { IpcMain } from 'electron';
import { getServices } from '../serviceManager';
import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import { 
  safeExecute, 
  createFailureResult, 
  createSuccessResult,
  ErrorMigrationHelpers 
} from '../../utils/modernErrorHandling';

/**
 * IPC handlers for Performance Monitoring operations
 */
export function registerPerformanceHandlers(ipcMain: IpcMain): string[] {
  const registeredEvents: string[] = [];
  logger.info('Registering performance monitoring IPC handlers');

  // Get current system metrics
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'performance:getCurrentMetrics',
    async (): Promise<ServiceResult<any>> => {
      return safeExecute(async () => {
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.performanceMonitoringService,
          'PerformanceMonitoringService',
          { service: 'PerformanceHandlers', operation: 'getCurrentMetrics' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }
        
        const metrics = services.performanceMonitoringService!.getCurrentMetrics();
        return { success: true, data: metrics };
      }, {
        service: 'PerformanceHandlers',
        operation: 'getCurrentMetrics'
      });
    },
    {
      context: 'Performance Handler',
      operation: 'Get Current Metrics'
    }
  ));

  // Get recent metrics history
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'performance:getRecentMetrics',
    async (count = 50): Promise<ServiceResult<any>> => {
      return safeExecute(async () => {
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.performanceMonitoringService,
          'PerformanceMonitoringService',
          { service: 'PerformanceHandlers', operation: 'getRecentMetrics' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }
        
        const metrics = services.performanceMonitoringService!.getRecentMetrics(count);
        return { success: true, data: metrics };
      }, {
        service: 'PerformanceHandlers',
        operation: 'getRecentMetrics'
      });
    },
    {
      context: 'Performance Handler',
      operation: 'Get Recent Metrics'
    }
  ));

  // Get service health status
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'performance:getServiceHealth',
    async (): Promise<ServiceResult<any>> => {
      return safeExecute(async () => {
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.performanceMonitoringService,
          'PerformanceMonitoringService',
          { service: 'PerformanceHandlers', operation: 'getServiceHealth' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }
        
        const health = services.performanceMonitoringService!.getServiceHealth();
        return { success: true, data: health };
      }, {
        service: 'PerformanceHandlers',
        operation: 'getServiceHealth'
      });
    },
    {
      context: 'Performance Handler',
      operation: 'Get Service Health'
    }
  ));

  // Get recent alerts
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'performance:getRecentAlerts',
    async (count = 20): Promise<ServiceResult<any>> => {
      return safeExecute(async () => {
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.performanceMonitoringService,
          'PerformanceMonitoringService',
          { service: 'PerformanceHandlers', operation: 'getRecentAlerts' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }
        
        const alerts = services.performanceMonitoringService!.getRecentAlerts(count);
        return { success: true, data: alerts };
      }, {
        service: 'PerformanceHandlers',
        operation: 'getRecentAlerts'
      });
    },
    {
      context: 'Performance Handler',
      operation: 'Get Recent Alerts'
    }
  ));

  // Get current thresholds
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'performance:getThresholds',
    async (): Promise<ServiceResult<any>> => {
      return safeExecute(async () => {
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.performanceMonitoringService,
          'PerformanceMonitoringService',
          { service: 'PerformanceHandlers', operation: 'getThresholds' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }
        
        const thresholds = services.performanceMonitoringService!.getThresholds();
        return { success: true, data: thresholds };
      }, {
        service: 'PerformanceHandlers',
        operation: 'getThresholds'
      });
    },
    {
      context: 'Performance Handler',
      operation: 'Get Thresholds'
    }
  ));

  // Update thresholds
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'performance:updateThresholds',
    async (newThresholds: any): Promise<ServiceResult<any>> => {
      return safeExecute(async () => {
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.performanceMonitoringService,
          'PerformanceMonitoringService',
          { service: 'PerformanceHandlers', operation: 'updateThresholds' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }
        
        services.performanceMonitoringService!.updateThresholds(newThresholds);
        return { success: true, message: 'Thresholds updated successfully' };
      }, {
        service: 'PerformanceHandlers',
        operation: 'updateThresholds'
      });
    },
    {
      context: 'Performance Handler',
      operation: 'Update Thresholds',
      requiredParams: ['newThresholds']
    }
  ));

  // Start monitoring
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'performance:startMonitoring',
    async (): Promise<ServiceResult<any>> => {
      return safeExecute(async () => {
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.performanceMonitoringService,
          'PerformanceMonitoringService',
          { service: 'PerformanceHandlers', operation: 'startMonitoring' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }
        
        services.performanceMonitoringService!.startMonitoring();
        return { success: true, message: 'Monitoring started' };
      }, {
        service: 'PerformanceHandlers',
        operation: 'startMonitoring'
      });
    },
    {
      context: 'Performance Handler',
      operation: 'Start Monitoring'
    }
  ));

  // Stop monitoring
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'performance:stopMonitoring',
    async (): Promise<ServiceResult<any>> => {
      return safeExecute(async () => {
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.performanceMonitoringService,
          'PerformanceMonitoringService',
          { service: 'PerformanceHandlers', operation: 'stopMonitoring' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }
        
        services.performanceMonitoringService!.stopMonitoring();
        return { success: true, message: 'Monitoring stopped' };
      }, {
        service: 'PerformanceHandlers',
        operation: 'stopMonitoring'
      });
    },
    {
      context: 'Performance Handler',
      operation: 'Stop Monitoring'
    }
  ));

  logger.info('Performance monitoring IPC handlers registered successfully', {
    eventCount: registeredEvents.length,
    events: registeredEvents
  });
  
  return registeredEvents;
}