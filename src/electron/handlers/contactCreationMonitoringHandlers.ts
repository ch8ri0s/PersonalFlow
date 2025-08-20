/**
 * Contact Creation Monitoring IPC handlers
 * Provides monitoring data and statistics for contact creation operations
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { ContactCreationMonitoringService } from '../../services/monitoring/ContactCreationMonitoringService';
import { UnifiedHandlerFactory } from './UnifiedHandlerFactory';

export function registerContactCreationMonitoringHandlers(
  ipcMain: IpcMain,
  services: Services
): void {
  const monitoringService = (services as any)
    .contactCreationMonitoringService as
    | ContactCreationMonitoringService
    | undefined;

  if (!monitoringService) {
    logger.warn(
      'ContactCreationMonitoringService not available, monitoring handlers disabled'
    );
    return;
  }

  /**
   * Get aggregated monitoring statistics
   */
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact-monitoring:getStats',
    async (timeWindowMs?: number) => {
      const stats = monitoringService.getAggregatedStats(timeWindowMs);
      logger.debug('Retrieved monitoring statistics', {
        timeWindowMs,
        totalOperations: stats.overall?.totalOperations || 0,
      });
      return { success: true, data: stats };
    },
    {
      context: 'ContactCreationMonitoringService',
      operation: 'getAggregatedStats',
    }
  );

  /**
   * Get recent alerts
   */
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact-monitoring:getAlerts',
    async (timeWindowMs?: number) => {
      const alerts = monitoringService.getRecentAlerts(timeWindowMs);
      logger.debug('Retrieved monitoring alerts', {
        timeWindowMs,
        alertCount: alerts.length,
        criticalAlerts: alerts.filter((a) => a.severity === 'critical').length,
      });
      return { success: true, data: alerts };
    },
    {
      context: 'ContactCreationMonitoringService',
      operation: 'getRecentAlerts',
    }
  );

  /**
   * Get metrics for a specific operation type
   */
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact-monitoring:getOperationMetrics',
    async (operation: string, timeWindowMs?: number) => {
      if (
        ![
          'duplicate_detection',
          'company_extraction',
          'linkedin_enrichment',
          'contact_creation',
        ].includes(operation)
      ) {
        throw new Error(`Invalid operation type: ${operation}`);
      }

      const metrics = monitoringService.getMetricsForOperation(
        operation as any,
        timeWindowMs
      );

      logger.debug('Retrieved operation metrics', {
        operation,
        timeWindowMs,
        metricCount: metrics.length,
      });

      return { success: true, data: metrics };
    },
    {
      context: 'ContactCreationMonitoringService',
      operation: 'getMetricsForOperation',
      requiredParams: ['operation'],
    }
  );

  /**
   * Update monitoring configuration
   */
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact-monitoring:updateConfig',
    async (config: any) => {
      monitoringService.updateConfig(config);
      logger.info('Updated monitoring configuration', { config });
      return { success: true, data: monitoringService.getConfig() };
    },
    {
      context: 'ContactCreationMonitoringService',
      operation: 'updateConfig',
      requiredParams: ['config'],
    }
  );

  /**
   * Get current monitoring configuration
   */
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact-monitoring:getConfig',
    async () => {
      const config = monitoringService.getConfig();
      logger.debug('Retrieved monitoring configuration');
      return { success: true, data: config };
    },
    {
      context: 'ContactCreationMonitoringService',
      operation: 'getConfig',
    }
  );

  /**
   * Enable/disable monitoring
   */
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact-monitoring:setEnabled',
    async (enabled: boolean) => {
      monitoringService.setEnabled(enabled);
      logger.info(
        `Contact creation monitoring ${enabled ? 'enabled' : 'disabled'}`
      );
      return { success: true, data: enabled };
    },
    {
      context: 'ContactCreationMonitoringService',
      operation: 'setEnabled',
      requiredParams: ['enabled'],
    }
  );

  /**
   * Get daily cost breakdown
   */
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact-monitoring:getDailyCosts',
    async (days: number = 7) => {
      // Get metrics for the past N days and calculate daily costs
      const timeWindowMs = days * 24 * 60 * 60 * 1000;
      const stats = monitoringService.getAggregatedStats(timeWindowMs);

      // This is a simplified implementation - in a real scenario, you'd want
      // to track daily costs more precisely in the monitoring service
      const dailyCosts = {
        totalCost: stats.overall.totalCost,
        averageDailyCost: stats.overall.totalCost / days,
        breakdown: {
          duplicate_detection: stats.duplicate_detection?.totalCost || 0,
          company_extraction: stats.company_extraction?.totalCost || 0,
          linkedin_enrichment: stats.linkedin_enrichment?.totalCost || 0,
        },
      };

      logger.debug('Retrieved daily cost breakdown', { days, dailyCosts });
      return { success: true, data: dailyCosts };
    },
    {
      context: 'ContactCreationMonitoringService',
      operation: 'getDailyCosts',
    }
  );

  /**
   * Update privacy settings
   */
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact-monitoring:updatePrivacySettings',
    async (settings: any) => {
      await monitoringService.updatePrivacySettings(settings);
      logger.info('Updated monitoring privacy settings', { settings });
      return { success: true, data: monitoringService.getConfig() };
    },
    {
      context: 'ContactCreationMonitoringService',
      operation: 'updatePrivacySettings',
      requiredParams: ['settings'],
    }
  );

  /**
   * Get privacy status
   */
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact-monitoring:getPrivacyStatus',
    async () => {
      const status = monitoringService.getPrivacyStatus();
      logger.debug('Retrieved monitoring privacy status');
      return { success: true, data: status };
    },
    {
      context: 'ContactCreationMonitoringService',
      operation: 'getPrivacyStatus',
    }
  );

  /**
   * Delete all local monitoring data
   */
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact-monitoring:deleteLocalData',
    async () => {
      const result = await monitoringService.deleteAllLocalData();
      logger.warn('Deleted all local monitoring data', result);
      return { success: true, data: result };
    },
    {
      context: 'ContactCreationMonitoringService',
      operation: 'deleteAllLocalData',
    }
  );

  /**
   * Delete external tracking data
   */
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact-monitoring:deleteExternalData',
    async () => {
      const result = await monitoringService.deleteExternalTrackingData();
      logger.warn('Attempted to delete external tracking data', result);
      return { success: true, data: result };
    },
    {
      context: 'ContactCreationMonitoringService',
      operation: 'deleteExternalTrackingData',
    }
  );

  /**
   * Reload privacy settings from storage
   */
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact-monitoring:reloadPrivacySettings',
    async () => {
      await monitoringService.reloadPrivacySettings();
      logger.info('Reloaded monitoring privacy settings');
      return { success: true, data: monitoringService.getConfig() };
    },
    {
      context: 'ContactCreationMonitoringService',
      operation: 'reloadPrivacySettings',
    }
  );

  /**
   * Export monitoring data for analysis
   */
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'contact-monitoring:exportData',
    async (timeWindowMs?: number, format: 'json' | 'csv' = 'json') => {
      const stats = monitoringService.getAggregatedStats(timeWindowMs);
      const alerts = monitoringService.getRecentAlerts(timeWindowMs);

      const exportData = {
        timestamp: new Date().toISOString(),
        timeWindow: timeWindowMs || 'default',
        statistics: stats,
        alerts: alerts,
        configuration: monitoringService.getConfig(),
      };

      if (format === 'csv') {
        // Convert to CSV format (simplified implementation)
        const csvHeader =
          'timestamp,operation,success_rate,avg_latency,total_cost,alert_count\n';
        const csvRows = Object.entries(stats)
          .filter(([key]) => key !== 'overall')
          .map(
            ([operation, data]: [string, any]) =>
              `${exportData.timestamp},${operation},${data.successRate},${data.averageLatency},${data.totalCost || 0},${alerts.filter((a) => a.metadata?.operation === operation).length}`
          )
          .join('\n');

        return {
          success: true,
          data: csvHeader + csvRows,
          filename: `contact-monitoring-${Date.now()}.csv`,
        };
      }

      logger.debug('Exported monitoring data', {
        format,
        timeWindowMs,
        dataSize: JSON.stringify(exportData).length,
      });

      return {
        success: true,
        data: exportData,
        filename: `contact-monitoring-${Date.now()}.json`,
      };
    },
    {
      context: 'ContactCreationMonitoringService',
      operation: 'exportData',
    }
  );

  logger.info('Contact creation monitoring IPC handlers registered');
}

export default registerContactCreationMonitoringHandlers;
