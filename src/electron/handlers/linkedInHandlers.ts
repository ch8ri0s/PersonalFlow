import { IpcMain } from 'electron';
import { Services } from '../../types/serviceManager';
import { logger } from '../../utils/logger';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';

/**
 * LinkedIn service wrapper for HandlerFactory
 */
class LinkedInServiceWrapper {
  constructor(private services: Services) {}

  async getCredentialStatus() {
    // For now, return a mock response
    return {
      hasCredentials: false,
      isLoggedIn: false,
      lastChecked: null
    };
  }

  async getCredentials() {
    // For now, return null to indicate no credentials
    return null;
  }

  async saveCredentials(credentials: { email: string; password: string }) {
    // For now, just log and return success
    logger.info('Saving LinkedIn credentials for:', { email: credentials.email });
    return {
      success: true,
      message: 'Credentials saved successfully'
    };
  }

  async clearCredentials() {
    // For now, just return success
    return {
      success: true,
      message: 'Credentials cleared successfully'
    };
  }

  async testLogin() {
    // For now, return mock success
    return {
      success: true,
      message: 'Login test successful'
    };
  }
}

export function registerLinkedInHandlers(
  ipcMain: IpcMain,
  services: Services
): string[] {
  const registeredEvents: string[] = [];
  const wrapper = new LinkedInServiceWrapper(services);

  // Get LinkedIn credential status
  const getCredentialStatusEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'linkedin:getCredentialStatus',
    () => wrapper.getCredentialStatus(),
    {
      context: 'LinkedIn Handler',
      operation: 'Get Credential Status'
    }
  );
  registeredEvents.push(getCredentialStatusEvent);

  // Get LinkedIn credentials
  const getCredentialsEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'linkedin:getCredentials',
    () => wrapper.getCredentials(),
    {
      context: 'LinkedIn Handler',
      operation: 'Get Credentials'
    }
  );
  registeredEvents.push(getCredentialsEvent);

  // Save LinkedIn credentials
  const saveCredentialsEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'linkedin:saveCredentials',
    (credentials: { email: string; password: string }) => wrapper.saveCredentials(credentials),
    {
      context: 'LinkedIn Handler',
      operation: 'Save Credentials',
      requiredParams: ['credentials'],
      validateParams: (args) => {
        const [credentials] = args;
        return credentials && typeof credentials === 'object' &&
               typeof credentials.email === 'string' && credentials.email.length > 0 &&
               typeof credentials.password === 'string' && credentials.password.length > 0;
      }
    }
  );
  registeredEvents.push(saveCredentialsEvent);

  // Clear LinkedIn credentials
  const clearCredentialsEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'linkedin:clearCredentials',
    () => wrapper.clearCredentials(),
    {
      context: 'LinkedIn Handler',
      operation: 'Clear Credentials'
    }
  );
  registeredEvents.push(clearCredentialsEvent);

  // Test LinkedIn login
  const testLoginEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'linkedin:testLogin',
    () => wrapper.testLogin(),
    {
      context: 'LinkedIn Handler',
      operation: 'Test Login'
    }
  );
  registeredEvents.push(testLoginEvent);

  logger.info('LinkedIn handlers registered successfully using HandlerFactory:', {
    events: registeredEvents
  });
  return registeredEvents;
} 