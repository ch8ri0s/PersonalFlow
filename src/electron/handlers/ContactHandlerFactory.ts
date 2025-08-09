import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { UnifiedHandlerFactory } from './UnifiedHandlerFactory';

export class ContactHandlerFactory extends UnifiedHandlerFactory {
  static createContactSpecificHandlers(
    ipcMain: IpcMain,
    service: any,
    eventPrefix: string
  ): string[] {
    const registeredEvents: string[] = [];

    // Contact method handlers
    if (typeof service.addContactMethod === 'function') {
      const addMethodEvent = this.createCustomHandler(
        ipcMain,
        `${eventPrefix}:addContactMethod`,
        (contactId: string, method: any) =>
          service.addContactMethod(contactId, method),
        {
          context: 'Contact Method Handler',
          operation: 'Add Contact Method',
          requiredParams: ['contactId', 'method'],
        }
      );
      registeredEvents.push(addMethodEvent);
    }

    if (typeof service.getContactMethods === 'function') {
      const getMethodsEvent = this.createCustomHandler(
        ipcMain,
        `${eventPrefix}:getContactMethods`,
        (contactId: string, methodType?: string) =>
          service.getContactMethods(contactId, methodType),
        {
          context: 'Contact Method Handler',
          operation: 'Get Contact Methods',
          requiredParams: ['contactId'],
        }
      );
      registeredEvents.push(getMethodsEvent);
    }

    if (typeof service.updateContactMethod === 'function') {
      const updateMethodEvent = this.createCustomHandler(
        ipcMain,
        `${eventPrefix}:updateContactMethod`,
        (methodId: string, updates: any) =>
          service.updateContactMethod(methodId, updates),
        {
          context: 'Contact Method Handler',
          operation: 'Update Contact Method',
          requiredParams: ['methodId', 'updates'],
        }
      );
      registeredEvents.push(updateMethodEvent);
    }

    if (typeof service.removeContactMethod === 'function') {
      const removeMethodEvent = this.createCustomHandler(
        ipcMain,
        `${eventPrefix}:removeContactMethod`,
        (methodId: string) => service.removeContactMethod(methodId),
        {
          context: 'Contact Method Handler',
          operation: 'Remove Contact Method',
          requiredParams: ['methodId'],
        }
      );
      registeredEvents.push(removeMethodEvent);
    }

    // Address handlers
    if (typeof service.addContactAddress === 'function') {
      const addAddressEvent = this.createCustomHandler(
        ipcMain,
        `${eventPrefix}:addContactAddress`,
        (contactId: string, addressData: any) =>
          service.addContactAddress(contactId, addressData),
        {
          context: 'Contact Address Handler',
          operation: 'Add Contact Address',
          requiredParams: ['contactId', 'addressData'],
        }
      );
      registeredEvents.push(addAddressEvent);
    }

    // Last contacted handler
    if (typeof service.updateLastContacted === 'function') {
      const updateLastContactedEvent = this.createCustomHandler(
        ipcMain,
        `${eventPrefix}:updateLastContacted`,
        (id: string, date?: string) => service.updateLastContacted(id, date),
        {
          context: 'Contact Handler',
          operation: 'Update Last Contacted',
          requiredParams: ['id'],
        }
      );
      registeredEvents.push(updateLastContactedEvent);
    }

    if (registeredEvents.length > 0) {
      logger.info('Registered contact-specific handlers:', registeredEvents);
    }

    return registeredEvents;
  }
}

export default ContactHandlerFactory;


