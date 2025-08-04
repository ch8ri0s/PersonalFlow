import { IpcMain } from 'electron';
import { getServices } from '../serviceManager';
import { logger } from '../../utils/logger';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';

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
    async () => {
      const services = getServices();
      if (!services.performanceMonitoringService) {
        throw new Error('Performance monitoring service not available');
      }
      
      const metrics = services.performanceMonitoringService.getCurrentMetrics();
      return { success: true, data: metrics };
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
    async (count = 50) => {
      const services = getServices();
      if (!services.performanceMonitoringService) {
        throw new Error('Performance monitoring service not available');
      }
      
      const metrics = services.performanceMonitoringService.getRecentMetrics(count);
      return { success: true, data: metrics };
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
    async () => {
      const services = getServices();
      if (!services.performanceMonitoringService) {
        throw new Error('Performance monitoring service not available');
      }
      
      const health = services.performanceMonitoringService.getServiceHealth();
      return { success: true, data: health };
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
    async (count = 20) => {
      const services = getServices();
      if (!services.performanceMonitoringService) {
        throw new Error('Performance monitoring service not available');
      }
      
      const alerts = services.performanceMonitoringService.getRecentAlerts(count);
      return { success: true, data: alerts };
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
    async () => {
      const services = getServices();
      if (!services.performanceMonitoringService) {
        throw new Error('Performance monitoring service not available');
      }
      
      const thresholds = services.performanceMonitoringService.getThresholds();
      return { success: true, data: thresholds };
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
    async (newThresholds: any) => {
      const services = getServices();
      if (!services.performanceMonitoringService) {
        throw new Error('Performance monitoring service not available');
      }
      
      services.performanceMonitoringService.updateThresholds(newThresholds);
      return { success: true, message: 'Thresholds updated successfully' };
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
    async () => {
      const services = getServices();
      if (!services.performanceMonitoringService) {
        throw new Error('Performance monitoring service not available');
      }
      
      services.performanceMonitoringService.startMonitoring();
      return { success: true, message: 'Monitoring started' };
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
    async () => {
      const services = getServices();
      if (!services.performanceMonitoringService) {
        throw new Error('Performance monitoring service not available');
      }
      
      services.performanceMonitoringService.stopMonitoring();
      return { success: true, message: 'Monitoring stopped' };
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