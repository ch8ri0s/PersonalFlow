import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { createSuccessResult } from '../../utils/ipcErrorHandler';

/**
 * Performance monitoring handlers (deprecated - replaced by privacy-compliant analytics)
 * These handlers are kept for backward compatibility but return minimal data
 */
export function registerPerformanceHandlers(ipcMain: IpcMain): string[] {
  const registeredEvents: string[] = [];
  logger.info('Registering deprecated performance monitoring handlers (privacy-compliant mode)');

  // All performance monitoring operations are deprecated for privacy compliance
  const deprecatedHandlers = [
    'performance:getCurrentMetrics',
    'performance:start',
    'performance:stop', 
    'performance:getMetricsHistory',
    'performance:getServiceHealth',
    'performance:setAlertThresholds',
    'performance:getAlertHistory',
    'performance:clearMetricsHistory'
  ];

  deprecatedHandlers.forEach(handlerName => {
    registeredEvents.push(handlerName);
    ipcMain.handle(handlerName, async () => {
      logger.debug(`${handlerName} requested (deprecated for privacy compliance)`);
      return createSuccessResult(
        null, 
        'Performance monitoring disabled for GDPR compliance. Use privacy-compliant analytics instead.'
      );
    });
  });

  logger.info(`Registered ${registeredEvents.length} deprecated performance monitoring handlers`);
  return registeredEvents;
}