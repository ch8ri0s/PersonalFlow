import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import BiometricAuthenticationService from '../../services/security/BiometricAuthenticationService';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import type { DatabaseService } from '../../types/services';

/**
 * Biometric Authentication IPC Handlers
 * Provides secure biometric authentication functionality via IPC
 */

// Service instance
let biometricService: BiometricAuthenticationService | null = null;

/**
 * Initialize biometric service with dependency injection
 */
export function initializeBiometricService(db: DatabaseService): void {
  try {
    biometricService = new BiometricAuthenticationService(db);
    logger.info('BiometricAuthenticationService initialized for IPC handlers');
  } catch (error) {
    logger.error('Failed to initialize BiometricAuthenticationService for IPC', { error });
  }
}

/**
 * Ensure service is available and initialized
 */
async function ensureServiceAvailable(): Promise<BiometricAuthenticationService> {
  if (!biometricService) {
    throw new Error('BiometricAuthenticationService not initialized');
  }
  
  if (!biometricService.isInitialized()) {
    await biometricService.initialize();
  }
  
  return biometricService;
}

// Register all biometric authentication handlers
export function registerBiometricHandlers(ipcMain: IpcMain): string[] {
  const registeredEvents: string[] = [];
  logger.info('Registering biometric authentication IPC handlers');
  
  // Get biometric authentication capabilities
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'biometric:getCapabilities',
    async () => {
      logger.info('Getting biometric capabilities');
      
      const service = await ensureServiceAvailable();
      const capabilities = await service.getCapabilities();
      
      logger.info('Biometric capabilities retrieved', { capabilities });
      
      return {
        success: true,
        data: capabilities,
        message: 'Capabilities retrieved successfully'
      };
    },
    {
      context: 'BiometricAuthentication',
      operation: 'getCapabilities'
    }
  ));

  // Get biometric authentication status for a user
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'biometric:getStatus',
    async (userId: string) => {
      logger.info('Getting biometric status', { userId: userId?.substring(0, 8) + '...' });
      
      if (!userId) {
        return {
          success: false,
          error: 'User ID is required'
        };
      }
      
      const service = await ensureServiceAvailable();
      const result = await service.getStatus(userId);
      
      logger.info('Biometric status retrieved', { 
        userId: userId?.substring(0, 8) + '...',
        success: result.success 
      });
      
      return result;
    },
    {
      context: 'BiometricAuthentication',
      operation: 'getStatus',
      requiredParams: ['userId']
    }
  ));

  // Authenticate user using biometrics
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'biometric:authenticate',
    async (reason?: string) => {
      logger.info('Biometric authentication requested', { hasReason: !!reason });
      
      const service = await ensureServiceAvailable();
      const result = await service.authenticate(reason);
      
      logger.info('Biometric authentication completed', { 
        success: result.success,
        method: result.data?.method
      });
      
      return result;
    },
    {
      context: 'BiometricAuthentication',
      operation: 'authenticate'
    }
  ));

  // Enable biometric authentication for a user
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'biometric:enable',
    async (userId: string) => {
      logger.info('Enabling biometric authentication', { userId: userId?.substring(0, 8) + '...' });
      
      if (!userId) {
        return {
          success: false,
          error: 'User ID is required'
        };
      }
      
      const service = await ensureServiceAvailable();
      const result = await service.enable(userId);
      
      logger.info('Biometric authentication enable completed', { 
        userId: userId?.substring(0, 8) + '...',
        success: result.success 
      });
      
      return result;
    },
    {
      context: 'BiometricAuthentication',
      operation: 'enable',
      requiredParams: ['userId']
    }
  ));

  // Disable biometric authentication for a user
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'biometric:disable',
    async (userId: string) => {
      logger.info('Disabling biometric authentication', { userId: userId?.substring(0, 8) + '...' });
      
      if (!userId) {
        return {
          success: false,
          error: 'User ID is required'
        };
      }
      
      const service = await ensureServiceAvailable();
      const result = await service.disable(userId);
      
      logger.info('Biometric authentication disable completed', { 
        userId: userId?.substring(0, 8) + '...',
        success: result.success 
      });
      
      return result;
    },
    {
      context: 'BiometricAuthentication',
      operation: 'disable',
      requiredParams: ['userId']
    }
  ));

  // Check if user is currently authenticated (session check)
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'biometric:isAuthenticated',
    async () => {
      logger.info('Checking biometric authentication session');
      
      const service = await ensureServiceAvailable();
      const isAuthenticated = service.isAuthenticated();
      
      logger.info('Biometric session check completed', { isAuthenticated });
      
      return {
        success: true,
        data: { isAuthenticated },
        message: 'Session status retrieved'
      };
    },
    {
      context: 'BiometricAuthentication',
      operation: 'isAuthenticated'
    }
  ));

  // Get current biometric settings
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'biometric:getSettings',
    async () => {
      logger.info('Getting biometric settings');
      
      const service = await ensureServiceAvailable();
      const settings = await service.getSettings();
      
      logger.info('Biometric settings retrieved', { 
        enabled: settings.enabled,
        method: settings.preferredMethod 
      });
      
      return {
        success: true,
        data: settings,
        message: 'Settings retrieved successfully'
      };
    },
    {
      context: 'BiometricAuthentication',
      operation: 'getSettings'
    }
  ));

  // Test biometric availability (non-authenticating check)
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'biometric:testAvailability',
    async () => {
      logger.info('Testing biometric availability');
      
      const service = await ensureServiceAvailable();
      const capabilities = await service.getCapabilities();
      
      const result = {
        available: capabilities.available,
        platform: capabilities.platform,
        methods: {
          touchID: capabilities.touchID,
          faceID: capabilities.faceID,
          windowsHello: capabilities.windowsHello
        },
        testTimestamp: Date.now()
      };
      
      logger.info('Biometric availability test completed', { result });
      
      return {
        success: true,
        data: result,
        message: 'Availability test completed'
      };
    },
    {
      context: 'BiometricAuthentication',
      operation: 'testAvailability'
    }
  ));

  // Prompt user for biometric authentication with custom message
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'biometric:prompt',
    async (message: string, userId?: string) => {
      logger.info('Prompting biometric authentication', { 
        hasMessage: !!message,
        userId: userId?.substring(0, 8) + '...' 
      });
      
      if (!message) {
        return {
          success: false,
          error: 'Authentication message is required'
        };
      }
      
      const service = await ensureServiceAvailable();
      
      // If userId provided, first check if biometric is enabled for that user
      if (userId) {
        const statusResult = await service.getStatus(userId);
        if (!statusResult.success || !statusResult.data?.enabled) {
          return {
            success: false,
            error: 'Biometric authentication is not enabled for this user'
          };
        }
      }
      
      const result = await service.authenticate(message);
      
      logger.info('Biometric authentication prompt completed', { 
        success: result.success,
        method: result.data?.method
      });
      
      return result;
    },
    {
      context: 'BiometricAuthentication',
      operation: 'prompt',
      requiredParams: ['message']
    }
  ));
  
  logger.info('Biometric authentication IPC handlers registered successfully', {
    eventCount: registeredEvents.length,
    events: registeredEvents
  });
  
  return registeredEvents;
}

// Clean up handlers on app shutdown
export function unregisterBiometricHandlers(ipcMain: IpcMain): void {
  logger.info('Unregistering biometric authentication IPC handlers');
  
  const channels = [
    'biometric:getCapabilities',
    'biometric:getStatus',
    'biometric:authenticate',
    'biometric:enable',
    'biometric:disable',
    'biometric:isAuthenticated',
    'biometric:getSettings',
    'biometric:testAvailability',
    'biometric:prompt'
  ];
  
  channels.forEach(channel => {
    ipcMain.removeAllListeners(channel);
  });
  
  // Shutdown service
  if (biometricService) {
    biometricService.shutdown().catch(error => {
      logger.error('Error shutting down BiometricAuthenticationService', { error });
    });
    biometricService = null;
  }
  
  logger.info('Biometric authentication IPC handlers unregistered');
}

// Export service instance for testing
export { biometricService };

// Error handling for biometric-specific errors
export function handleBiometricError(error: Error, context: string): object {
  logger.error('Biometric authentication error', { 
    context, 
    error: error.message,
    stack: error.stack 
  });
  
  // Map common biometric errors to user-friendly messages
  const errorMappings: Record<string, string> = {
    'Touch ID prompt not available': 'Touch ID is not available on this device',
    'Windows Hello authentication failed': 'Windows Hello authentication was cancelled or failed',
    'Biometric authentication not available': 'This device does not support biometric authentication',
    'Biometric authentication is disabled': 'Biometric authentication is disabled in settings',
    'Database not available': 'Application database is not accessible'
  };
  
  const userMessage = errorMappings[error.message] || error.message;
  
  return {
    success: false,
    error: userMessage,
    code: 'BIOMETRIC_ERROR',
    context
  };
}

export default {
  registerBiometricHandlers,
  unregisterBiometricHandlers,
  initializeBiometricService,
  handleBiometricError
}; 