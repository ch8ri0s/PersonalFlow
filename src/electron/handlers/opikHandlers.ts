import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import {
  createSuccessResult,
  createErrorResult,
  IpcErrorCode
} from '../../utils/ipcErrorHandler';

/**
 * Register Opik-related IPC handlers using HandlerFactory pattern
 * Provides secure access to Opik observability functionality from the renderer
 */
export function registerOpikHandlers(ipcMain: IpcMain): string[] {
  const registeredEvents: string[] = [];
  logger.info('Registering Opik handlers');

  // Get Opik configuration
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'opik:getConfiguration',
    async () => {
      logger.info('Opik get configuration request received');
      const services = getServices();
      const opikService = services.opikService;
      
      if (!opikService) {
        throw new Error('Opik service not available');
      }
      
      return await opikService.getConfiguration();
    },
    {
      context: 'Opik Handler',
      operation: 'Get Configuration'
    }
  ));

  // Update Opik configuration
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'opik:updateConfiguration',
    async (config: any) => {
      logger.info('Opik update configuration request received', { 
        hasApiKey: !!config.apiKey,
        enabled: config.enabled,
        projectName: config.projectName 
      });
      
      const services = getServices();
      const opikService = services.opikService;
      
      if (!opikService) {
        throw new Error('Opik service not available');
      }
      
      return await opikService.updateConfiguration(config);
    },
    {
      context: 'Opik Handler',
      operation: 'Update Configuration',
      requiredParams: ['config']
    }
  ));

  // Enable/disable Opik service
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'opik:setEnabled',
    async (enabled: boolean) => {
      logger.info('Opik set enabled request received', { enabled });
      const services = getServices();
      const opikService = services.opikService;
      
      if (!opikService) {
        throw new Error('Opik service not available');
      }
      
      return await opikService.setEnabled(enabled);
    },
    {
      context: 'Opik Handler',
      operation: 'Set Enabled',
      requiredParams: ['enabled']
    }
  ));

  // Check if Opik is enabled
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'opik:isEnabled',
    async () => {
      const services = getServices();
      const opikService = services.opikService;
      
      if (!opikService) {
        return createSuccessResult(false, 'Opik service not available');
      }

      const isEnabled = opikService.isEnabled();
      logger.debug('Opik enabled status requested', { isEnabled });
      return createSuccessResult(isEnabled);
    },
    {
      context: 'Opik Handler',
      operation: 'Is Enabled'
    }
  ));

  // Create a trace manually (for custom tracking)
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'opik:createTrace',
    async (name: string, input: any, metadata?: any, tags?: string[]) => {
      const services = getServices();
      const opikService = services.opikService;
      
      if (!opikService) {
        throw new Error('Opik service not available');
      }
      
      return await opikService.createTrace(name, input, metadata, tags);
    },
    {
      context: 'Opik Handler',
      operation: 'Create Trace',
      requiredParams: ['name', 'input']
    }
  ));

  // Complete a trace
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'opik:completeTrace',
    async (traceId: string, output: any, metadata?: any, feedbackScores?: any[]) => {
      const services = getServices();
      const opikService = services.opikService;
      
      if (!opikService) {
        throw new Error('Opik service not available');
      }
      
      return await opikService.completeTrace(traceId, output, metadata, feedbackScores);
    },
    {
      context: 'Opik Handler',
      operation: 'Complete Trace',
      requiredParams: ['traceId', 'output']
    }
  ));

  // Add feedback score to a trace
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'opik:addFeedbackScore',
    async (traceId: string, name: string, value: number, reason?: string) => {
      const services = getServices();
      const opikService = services.opikService;
      
      if (!opikService) {
        throw new Error('Opik service not available');
      }
      
      return await opikService.addFeedbackScore(traceId, name, value, reason);
    },
    {
      context: 'Opik Handler',
      operation: 'Add Feedback Score',
      requiredParams: ['traceId', 'name', 'value']
    }
  ));

  // Create an evaluation dataset
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'opik:createDataset',
    async (name: string, description?: string) => {
      const services = getServices();
      const opikService = services.opikService;
      
      if (!opikService) {
        throw new Error('Opik service not available');
      }
      
      return await opikService.createDataset(name, description);
    },
    {
      context: 'Opik Handler',
      operation: 'Create Dataset',
      requiredParams: ['name']
    }
  ));

  // Test Opik connection
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'opik:testConnection',
    async () => {
      logger.info('Opik test connection request received');
      const services = getServices();
      const opikService = services.opikService;
      
      if (!opikService) {
        throw new Error('Opik service not available');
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
        throw new Error('Failed to test Opik connection');
      }
    },
    {
      context: 'Opik Handler',
      operation: 'Test Connection'
    }
  ));

  logger.info('Opik handlers registered successfully', {
    eventCount: registeredEvents.length,
    events: registeredEvents
  });
  
  return registeredEvents;
} 