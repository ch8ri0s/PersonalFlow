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

  async importContacts(params?: { limit?: number; offset?: number; groupId?: string }): Promise<ServiceResult<any>> {
    return withServiceCall(
      'MacContactsBridge',
      this.bridge,
      async () => {
        const result = await this.bridge.bulkImport(params);
        return createSuccessResult(result, 'Contacts imported successfully');
      }
    );
  }

  async exportContacts(contacts: any[]): Promise<ServiceResult<any>> {
    return withServiceCall(
      'MacContactsBridge',
      this.bridge,
      async () => {
        const result = await this.bridge.bulkExport(contacts);
        return createSuccessResult(result, 'Contacts exported successfully');
      }
    );
  }

  async getGroups(): Promise<ServiceResult<any>> {
    return withServiceCall(
      'MacContactsBridge',
      this.bridge,
      async () => {
        const groups = await this.bridge.getGroups();
        return createSuccessResult(groups, 'Contact groups retrieved successfully');
      }
    );
  }

  async getChanges(sinceToken?: string): Promise<ServiceResult<any>> {
    return withServiceCall(
      'MacContactsBridge',
      this.bridge,
      async () => {
        const changes = await this.bridge.getChanges(sinceToken);
        return createSuccessResult(changes, 'Contact changes retrieved successfully');
      }
    );
  }


  async createContact(contact: any): Promise<ServiceResult<any>> {
    return withServiceCall(
      'MacContactsBridge',
      this.bridge,
      async () => {
        const created = await this.bridge.create(contact);
        if (!created) {
          return createErrorResult(
            new Error('Failed to create contact'),
            IpcErrorCode.INTERNAL_ERROR,
            'MacContactsBridge'
          );
        }
        return createSuccessResult(created, 'Contact created successfully');
      }
    );
  }

  async updateContact(id: string, contact: any): Promise<ServiceResult<any>> {
    return withServiceCall(
      'MacContactsBridge',
      this.bridge,
      async () => {
        const updated = await this.bridge.update(id, contact);
        if (!updated) {
          return createErrorResult(
            new Error('Failed to update contact'),
            IpcErrorCode.INTERNAL_ERROR,
            'MacContactsBridge'
          );
        }
        return createSuccessResult(updated, 'Contact updated successfully');
      }
    );
  }

  async deleteContact(id: string): Promise<ServiceResult<any>> {
    return withServiceCall(
      'MacContactsBridge',
      this.bridge,
      async () => {
        const deleted = await this.bridge.delete(id);
        if (!deleted) {
          return createErrorResult(
            new Error('Failed to delete contact'),
            IpcErrorCode.INTERNAL_ERROR,
            'MacContactsBridge'
          );
        }
        return createSuccessResult({ success: true }, 'Contact deleted successfully');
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

  // Import contacts handler
  const importEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contactsNative:import',
    (params?: any) => wrapper.importContacts(params),
    {
      context: 'Mac Contacts Handler',
      operation: 'Import Contacts',
    }
  );
  events.push(importEvent);

  // Export contacts handler
  const exportEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contactsNative:export',
    (contacts: any[]) => wrapper.exportContacts(contacts),
    {
      context: 'Mac Contacts Handler',
      operation: 'Export Contacts',
      requiredParams: ['contacts'],
    }
  );
  events.push(exportEvent);

  // Get groups handler
  const getGroupsEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contactsNative:getGroups',
    () => wrapper.getGroups(),
    {
      context: 'Mac Contacts Handler',
      operation: 'Get Contact Groups',
    }
  );
  events.push(getGroupsEvent);

  // Get changes handler
  const getChangesEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contactsNative:getChanges',
    (sinceToken?: string) => wrapper.getChanges(sinceToken),
    {
      context: 'Mac Contacts Handler',
      operation: 'Get Contact Changes',
    }
  );
  events.push(getChangesEvent);

  // Create contact handler
  const createEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contactsNative:create',
    (contact: any) => wrapper.createContact(contact),
    {
      context: 'Mac Contacts Handler',
      operation: 'Create Contact',
      requiredParams: ['contact'],
    }
  );
  events.push(createEvent);

  // Update contact handler
  const updateEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contactsNative:update',
    (id: string, contact: any) => wrapper.updateContact(id, contact),
    {
      context: 'Mac Contacts Handler',
      operation: 'Update Contact',
      requiredParams: ['id', 'contact'],
    }
  );
  events.push(updateEvent);

  // Delete contact handler
  const deleteEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contactsNative:delete',
    (id: string) => wrapper.deleteContact(id),
    {
      context: 'Mac Contacts Handler',
      operation: 'Delete Contact',
      requiredParams: ['id'],
    }
  );
  events.push(deleteEvent);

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


  logger.info('Mac Contacts handlers registered successfully using HandlerFactory:', {
    events: events,
  });

  return events;
}
