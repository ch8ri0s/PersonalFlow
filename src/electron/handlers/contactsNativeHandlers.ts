import { IpcMain } from 'electron';
import { MacContactsBridge } from '../services/MacContactsBridge';
import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import {
  createSuccessResult,
  createErrorResult,
  withServiceCall,
  IpcErrorCode,
} from '../../utils/ipcErrorHandler';

/**
 * macOS Contacts service wrapper for HandlerFactory
 */
class MacContactsServiceWrapper {
  constructor(private bridge: MacContactsBridge) {}

  async getStatus(): Promise<ServiceResult<any>> {
    return withServiceCall(
      'MacContactsBridge',
      this.bridge,
      async () => {
        const status = await this.bridge.getStatus();
        return createSuccessResult(status, 'Mac Contacts status retrieved successfully');
      }
    );
  }

  async enable(): Promise<ServiceResult<any>> {
    return withServiceCall(
      'MacContactsBridge',
      this.bridge,
      async () => {
        const result = await this.bridge.enable();
        return createSuccessResult(result, 'Mac Contacts enabled successfully');
      }
    );
  }

  async disable(): Promise<ServiceResult<any>> {
    return withServiceCall(
      'MacContactsBridge',
      this.bridge,
      async () => {
        const result = await this.bridge.disable();
        return createSuccessResult(result, 'Mac Contacts disabled successfully');
      }
    );
  }

  async list(params?: any): Promise<ServiceResult<any>> {
    return withServiceCall(
      'MacContactsBridge',
      this.bridge,
      async () => {
        const contacts = await this.bridge.list(params);
        return createSuccessResult(contacts, 'Mac Contacts list retrieved successfully');
      }
    );
  }

  async search(query: string): Promise<ServiceResult<any>> {
    return withServiceCall(
      'MacContactsBridge',
      this.bridge,
      async () => {
        if (!query || typeof query !== 'string' || query.trim() === '') {
          return createErrorResult(
            'Search query is required',
            IpcErrorCode.VALIDATION_ERROR,
            'Mac Contacts Search'
          );
        }

        const results = await this.bridge.search(query);
        return createSuccessResult(results, 'Mac Contacts search completed successfully');
      }
    );
  }

  async getById(id: string): Promise<ServiceResult<any>> {
    return withServiceCall(
      'MacContactsBridge',
      this.bridge,
      async () => {
        if (!id || typeof id !== 'string' || id.trim() === '') {
          return createErrorResult(
            'Contact ID is required',
            IpcErrorCode.VALIDATION_ERROR,
            'Mac Contacts Get By ID'
          );
        }

        const contact = await this.bridge.getById(id);
        return createSuccessResult(contact, 'Mac Contact retrieved successfully');
      }
    );
  }

  async getChanges(sinceToken?: string): Promise<ServiceResult<any>> {
    return withServiceCall(
      'MacContactsBridge',
      this.bridge,
      async () => {
        const changes = await this.bridge.getChanges(sinceToken);
        return createSuccessResult(changes, 'Mac Contacts changes retrieved successfully');
      }
    );
  }
}

export function registerContactsNativeHandlers(ipcMain: IpcMain): string[] {
  // Only register on macOS
  if (process.platform !== 'darwin') {
    logger.info('Skipping macOS Contacts handlers: not running on macOS');
    return [];
  }

  const events: string[] = [];
  const bridge = MacContactsBridge.getInstance();
  const wrapper = new MacContactsServiceWrapper(bridge);

  // Get status handler
  const getStatusEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contactsNative:getStatus',
    () => wrapper.getStatus(),
    {
      context: 'Mac Contacts Handler',
      operation: 'Get Status',
    }
  );
  events.push(getStatusEvent);

  // Enable handler
  const enableEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contactsNative:enable',
    () => wrapper.enable(),
    {
      context: 'Mac Contacts Handler',
      operation: 'Enable Access',
    }
  );
  events.push(enableEvent);

  // Disable handler
  const disableEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contactsNative:disable',
    () => wrapper.disable(),
    {
      context: 'Mac Contacts Handler',
      operation: 'Disable Access',
    }
  );
  events.push(disableEvent);

  // List contacts handler
  const listEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contactsNative:list',
    (params?: any) => wrapper.list(params),
    {
      context: 'Mac Contacts Handler',
      operation: 'List Contacts',
    }
  );
  events.push(listEvent);

  // Search contacts handler
  const searchEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contactsNative:search',
    (query: string) => wrapper.search(query),
    {
      context: 'Mac Contacts Handler',
      operation: 'Search Contacts',
      requiredParams: ['query'],
      validateParams: (args) => {
        const [query] = args;
        return typeof query === 'string' && query.trim().length > 0;
      },
    }
  );
  events.push(searchEvent);

  // Get contact by ID handler
  const getByIdEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contactsNative:getById',
    (id: string) => wrapper.getById(id),
    {
      context: 'Mac Contacts Handler',
      operation: 'Get Contact By ID',
      requiredParams: ['id'],
      validateParams: (args) => {
        const [id] = args;
        return typeof id === 'string' && id.trim().length > 0;
      },
    }
  );
  events.push(getByIdEvent);

  // Get changes handler
  const getChangesEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contactsNative:getChanges',
    (sinceToken?: string) => wrapper.getChanges(sinceToken),
    {
      context: 'Mac Contacts Handler',
      operation: 'Get Changes',
      validateParams: (args) => {
        const [sinceToken] = args;
        return !sinceToken || typeof sinceToken === 'string';
      },
    }
  );
  events.push(getChangesEvent);

  logger.info('Mac Contacts handlers registered successfully using HandlerFactory:', {
    events: events,
  });

  return events;
}
