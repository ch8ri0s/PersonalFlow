import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';
import { ServiceResult } from '../../types/services';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import {
  createSuccessResult,
  createErrorResult,
  IpcErrorCode
} from '../../utils/ipcErrorHandler';
import { 
  safeExecute, 
  createFailureResult, 
  ErrorMigrationHelpers 
} from '../../utils/modernErrorHandling';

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
    async (): Promise<ServiceResult<any>> => {
      return safeExecute(async () => {
        logger.info('Opik get configuration request received');
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.opikService,
          'OpikService',
          { service: 'OpikHandlers', operation: 'getConfiguration' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }
        
        return await services.opikService!.getConfiguration();
      }, {
        service: 'OpikHandlers',
        operation: 'getConfiguration'
      });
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
    async (config: any): Promise<ServiceResult<any>> => {
      return safeExecute(async () => {
        logger.info('Opik update configuration request received', { 
          hasApiKey: !!config.apiKey,
          enabled: config.enabled,
          projectName: config.projectName 
        });
        
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.opikService,
          'OpikService',
          { service: 'OpikHandlers', operation: 'updateConfiguration' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }
        
        return await services.opikService!.updateConfiguration(config);
      }, {
        service: 'OpikHandlers',
        operation: 'updateConfiguration'
      });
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
    async (enabled: boolean): Promise<ServiceResult<any>> => {
      return safeExecute(async () => {
        logger.info('Opik set enabled request received', { enabled });
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.opikService,
          'OpikService',
          { service: 'OpikHandlers', operation: 'setEnabled' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }
        
        return await services.opikService!.setEnabled(enabled);
      }, {
        service: 'OpikHandlers',
        operation: 'setEnabled'
      });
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
    async (): Promise<ServiceResult<any>> => {
      return safeExecute(async () => {
        const services = getServices();
        const opikService = services.opikService;
        
        if (!opikService) {
          return createSuccessResult(false, 'Opik service not available');
        }

        const isEnabled = opikService.isEnabled();
        logger.debug('Opik enabled status requested', { isEnabled });
        return createSuccessResult(isEnabled);
      }, {
        service: 'OpikHandlers',
        operation: 'isEnabled'
      });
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
    async (name: string, input: any, metadata?: any, tags?: string[]): Promise<ServiceResult<any>> => {
      return safeExecute(async () => {
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.opikService,
          'OpikService',
          { service: 'OpikHandlers', operation: 'createTrace' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }
        
        return await services.opikService!.createTrace(name, input, metadata, tags);
      }, {
        service: 'OpikHandlers',
        operation: 'createTrace'
      });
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
    async (traceId: string, output: any, metadata?: any, feedbackScores?: any[]): Promise<ServiceResult<any>> => {
      return safeExecute(async () => {
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.opikService,
          'OpikService',
          { service: 'OpikHandlers', operation: 'completeTrace' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }
        
        return await services.opikService!.completeTrace(traceId, output, metadata, feedbackScores);
      }, {
        service: 'OpikHandlers',
        operation: 'completeTrace'
      });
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
    async (traceId: string, name: string, value: number, reason?: string): Promise<ServiceResult<any>> => {
      return safeExecute(async () => {
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.opikService,
          'OpikService',
          { service: 'OpikHandlers', operation: 'addFeedbackScore' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }
        
        return await services.opikService!.addFeedbackScore(traceId, name, value, reason);
      }, {
        service: 'OpikHandlers',
        operation: 'addFeedbackScore'
      });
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
    async (name: string, description?: string): Promise<ServiceResult<any>> => {
      return safeExecute(async () => {
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.opikService,
          'OpikService',
          { service: 'OpikHandlers', operation: 'createDataset' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }
        
        return await services.opikService!.createDataset(name, description);
      }, {
        service: 'OpikHandlers',
        operation: 'createDataset'
      });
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
    async (): Promise<ServiceResult<any>> => {
      return safeExecute(async () => {
        logger.info('Opik test connection request received');
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.opikService,
          'OpikService',
          { service: 'OpikHandlers', operation: 'testConnection' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }

        const opikService = services.opikService!;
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
      }, {
        service: 'OpikHandlers',
        operation: 'testConnection'
      });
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