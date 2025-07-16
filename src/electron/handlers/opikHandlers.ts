import { ipcMain } from 'electron';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';
import {
  withErrorHandling,
  withServiceCall,
  createSuccessResult,
  createErrorResult,
  IpcErrorCode
} from '../../utils/ipcErrorHandler';

/**
 * Register Opik-related IPC handlers
 * Provides secure access to Opik observability functionality from the renderer
 */
export function registerOpikHandlers(): void {
  logger.info('Registering Opik handlers');

  /**
   * Get Opik configuration
   */
  ipcMain.handle('opik:getConfiguration', withErrorHandling(async (event) => {
    logger.info('Opik get configuration request received');
    const services = getServices();
    const opikService = services.opikService;
    
    return await withServiceCall(
      'OpikService',
      opikService,
      () => opikService!.getConfiguration(),
      { operation: 'get configuration' }
    );
  }, { context: 'Opik Handler', operation: 'Get Configuration' }));

  /**
   * Update Opik configuration
   */
  ipcMain.handle('opik:updateConfiguration', withErrorHandling(async (event, config: any) => {
    logger.info('Opik update configuration request received', { 
      hasApiKey: !!config.apiKey,
      enabled: config.enabled,
      projectName: config.projectName 
    });
    
    const services = getServices();
    const opikService = services.opikService;
    
    return await withServiceCall(
      'OpikService',
      opikService,
      () => opikService!.updateConfiguration(config),
      { operation: 'update configuration' }
    );
  }, { context: 'Opik Handler', operation: 'Update Configuration' }));

  /**
   * Enable/disable Opik service
   */
  ipcMain.handle('opik:setEnabled', withErrorHandling(async (event, enabled: boolean) => {
    logger.info('Opik set enabled request received', { enabled });
    const services = getServices();
    const opikService = services.opikService;
    
    return await withServiceCall(
      'OpikService',
      opikService,
      () => opikService!.setEnabled(enabled),
      { operation: 'set enabled' }
    );
  }, { context: 'Opik Handler', operation: 'Set Enabled' }));

  /**
   * Check if Opik is enabled
   */
  ipcMain.handle('opik:isEnabled', withErrorHandling(async (event) => {
    const services = getServices();
    const opikService = services.opikService;
    
    if (!opikService) {
      return createSuccessResult(false, 'Opik service not available');
    }

    const isEnabled = opikService.isEnabled();
    logger.debug('Opik enabled status requested', { isEnabled });
    return createSuccessResult(isEnabled);
  }, { context: 'Opik Handler', operation: 'Is Enabled' }));

  /**
   * Create a trace manually (for custom tracking)
   */
  ipcMain.handle('opik:createTrace', withErrorHandling(async (event, name: string, input: any, metadata?: any, tags?: string[]) => {
    const services = getServices();
    const opikService = services.opikService;
    
    return await withServiceCall(
      'OpikService',
      opikService,
      () => opikService!.createTrace(name, input, metadata, tags),
      { operation: 'create trace' }
    );
  }, { context: 'Opik Handler', operation: 'Create Trace' }));

  /**
   * Complete a trace
   */
  ipcMain.handle('opik:completeTrace', withErrorHandling(async (event, traceId: string, output: any, metadata?: any, feedbackScores?: any[]) => {
    const services = getServices();
    const opikService = services.opikService;
    
    return await withServiceCall(
      'OpikService',
      opikService,
      () => opikService!.completeTrace(traceId, output, metadata, feedbackScores),
      { operation: 'complete trace' }
    );
  }, { context: 'Opik Handler', operation: 'Complete Trace' }));

  /**
   * Add feedback score to a trace
   */
  ipcMain.handle('opik:addFeedbackScore', withErrorHandling(async (event, traceId: string, name: string, value: number, reason?: string) => {
    const services = getServices();
    const opikService = services.opikService;
    
    return await withServiceCall(
      'OpikService',
      opikService,
      () => opikService!.addFeedbackScore(traceId, name, value, reason),
      { operation: 'add feedback score' }
    );
  }, { context: 'Opik Handler', operation: 'Add Feedback Score' }));

  /**
   * Create an evaluation dataset
   */
  ipcMain.handle('opik:createDataset', withErrorHandling(async (event, name: string, description?: string) => {
    const services = getServices();
    const opikService = services.opikService;
    
    return await withServiceCall(
      'OpikService',
      opikService,
      () => opikService!.createDataset(name, description),
      { operation: 'create dataset' }
    );
  }, { context: 'Opik Handler', operation: 'Create Dataset' }));

  /**
   * Test Opik connection
   */
  ipcMain.handle('opik:testConnection', withErrorHandling(async (event) => {
    logger.info('Opik test connection request received');
    const services = getServices();
    const opikService = services.opikService;
    
    if (!opikService) {
      return createErrorResult(
        'Opik service not available',
        IpcErrorCode.SERVICE_UNAVAILABLE
      );
    }

    try {
      const isEnabled = opikService.isEnabled();
      const config = opikService.getConfiguration();
      
      return createSuccessResult({
        connected: isEnabled,
        configuration: {
          enabled: config.enabled,
          hasApiKey: !!config.apiKey,
          endpoint: config.endpoint,
          projectName: config.projectName
        }
      });
    } catch (error) {
      logger.error('Opik connection test failed', { error });
      return createErrorResult(
        'Failed to test Opik connection',
        IpcErrorCode.UNKNOWN_ERROR
      );
    }
  }, { context: 'Opik Handler', operation: 'Test Connection' }));

  logger.info('Opik handlers registered successfully');
} 