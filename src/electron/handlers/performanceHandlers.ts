import { ipcMain } from 'electron';
import { getServices } from '../serviceManager';
import { logger } from '../../utils/logger';

/**
 * IPC handlers for Performance Monitoring operations
 */
export function registerPerformanceHandlers(): void {
  logger.info('Registering performance monitoring IPC handlers');

  // Get current system metrics
  ipcMain.handle('performance:getCurrentMetrics', async () => {
    try {
      const services = getServices();
      if (!services.performanceMonitoringService) {
        return { success: false, error: 'Performance monitoring service not available' };
      }
      
      const metrics = services.performanceMonitoringService.getCurrentMetrics();
      return { success: true, data: metrics };
    } catch (error) {
      logger.error('Failed to get current metrics', error as Error);
      return { success: false, error: (error as Error).message };
    }
  });

  // Get recent metrics history
  ipcMain.handle('performance:getRecentMetrics', async (_, count = 50) => {
    try {
      const services = getServices();
      if (!services.performanceMonitoringService) {
        return { success: false, error: 'Performance monitoring service not available' };
      }
      
      const metrics = services.performanceMonitoringService.getRecentMetrics(count);
      return { success: true, data: metrics };
    } catch (error) {
      logger.error('Failed to get recent metrics', error as Error);
      return { success: false, error: (error as Error).message };
    }
  });

  // Get service health status
  ipcMain.handle('performance:getServiceHealth', async () => {
    try {
      const services = getServices();
      if (!services.performanceMonitoringService) {
        return { success: false, error: 'Performance monitoring service not available' };
      }
      
      const health = services.performanceMonitoringService.getServiceHealth();
      return { success: true, data: health };
    } catch (error) {
      logger.error('Failed to get service health', error as Error);
      return { success: false, error: (error as Error).message };
    }
  });

  // Get recent alerts
  ipcMain.handle('performance:getRecentAlerts', async (_, count = 20) => {
    try {
      const services = getServices();
      if (!services.performanceMonitoringService) {
        return { success: false, error: 'Performance monitoring service not available' };
      }
      
      const alerts = services.performanceMonitoringService.getRecentAlerts(count);
      return { success: true, data: alerts };
    } catch (error) {
      logger.error('Failed to get recent alerts', error as Error);
      return { success: false, error: (error as Error).message };
    }
  });

  // Get current thresholds
  ipcMain.handle('performance:getThresholds', async () => {
    try {
      const services = getServices();
      if (!services.performanceMonitoringService) {
        return { success: false, error: 'Performance monitoring service not available' };
      }
      
      const thresholds = services.performanceMonitoringService.getThresholds();
      return { success: true, data: thresholds };
    } catch (error) {
      logger.error('Failed to get thresholds', error as Error);
      return { success: false, error: (error as Error).message };
    }
  });

  // Update thresholds
  ipcMain.handle('performance:updateThresholds', async (_, newThresholds) => {
    try {
      const services = getServices();
      if (!services.performanceMonitoringService) {
        return { success: false, error: 'Performance monitoring service not available' };
      }
      
      services.performanceMonitoringService.updateThresholds(newThresholds);
      return { success: true, message: 'Thresholds updated successfully' };
    } catch (error) {
      logger.error('Failed to update thresholds', error as Error);
      return { success: false, error: (error as Error).message };
    }
  });

  // Start monitoring
  ipcMain.handle('performance:startMonitoring', async () => {
    try {
      const services = getServices();
      if (!services.performanceMonitoringService) {
        return { success: false, error: 'Performance monitoring service not available' };
      }
      
      services.performanceMonitoringService.startMonitoring();
      return { success: true, message: 'Monitoring started' };
    } catch (error) {
      logger.error('Failed to start monitoring', error as Error);
      return { success: false, error: (error as Error).message };
    }
  });

  // Stop monitoring
  ipcMain.handle('performance:stopMonitoring', async () => {
    try {
      const services = getServices();
      if (!services.performanceMonitoringService) {
        return { success: false, error: 'Performance monitoring service not available' };
      }
      
      services.performanceMonitoringService.stopMonitoring();
      return { success: true, message: 'Monitoring stopped' };
    } catch (error) {
      logger.error('Failed to stop monitoring', error as Error);
      return { success: false, error: (error as Error).message };
    }
  });

  logger.info('Performance monitoring IPC handlers registered successfully');
}