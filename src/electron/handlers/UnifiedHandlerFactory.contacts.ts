import { IpcMain } from 'electron';
import { createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';
import { logger } from '../../utils/logger';

/**
 * Register contact method handlers
 */
export function registerContactMethodHandlers(
  ipcMain: IpcMain,
  service: any,
  registeredEvents: string[]
): void {
  // Add contact method handler
  if (typeof service.addContactMethod === 'function') {
    ipcMain.handle('contact:addContactMethod', async (_event, contactId: string, methodData: any) => {
      try {
        if (!contactId) {
          return createErrorResult(
            'Contact ID is required',
            IpcErrorCode.VALIDATION_ERROR,
            'Contact Add Contact Method'
          );
        }

        const result = await service.addContactMethod(contactId, methodData);
        return result;
      } catch (error) {
        logger.error('Failed to add contact method:', { error });
        return createErrorResult(
          error instanceof Error ? error.message : 'Failed to add contact method',
          IpcErrorCode.INTERNAL_ERROR,
          'Contact Add Contact Method'
        );
      }
    });
    registeredEvents.push('contact:addContactMethod');
  }

  // Get contact methods handler
  if (typeof service.getContactMethods === 'function') {
    ipcMain.handle('contact:getContactMethods', async (_event, contactId: string, methodType?: string) => {
      try {
        if (!contactId) {
          return createErrorResult(
            'Contact ID is required',
            IpcErrorCode.VALIDATION_ERROR,
            'Contact Get Contact Methods'
          );
        }

        const result = await service.getContactMethods(contactId, methodType);
        return result;
      } catch (error) {
        logger.error('Failed to get contact methods:', { error });
        return createErrorResult(
          error instanceof Error ? error.message : 'Failed to get contact methods',
          IpcErrorCode.INTERNAL_ERROR,
          'Contact Get Contact Methods'
        );
      }
    });
    registeredEvents.push('contact:getContactMethods');
  }
}

/**
 * Register contact address handlers
 */
export function registerContactAddressHandlers(
  ipcMain: IpcMain,
  service: any,
  registeredEvents: string[]
): void {
  if (typeof service.addContactAddress === 'function') {
    ipcMain.handle('contact:addContactAddress', async (_event, contactId: string, addressData: any) => {
      try {
        if (!contactId) {
          return createErrorResult(
            'Contact ID is required',
            IpcErrorCode.VALIDATION_ERROR,
            'Contact Add Contact Address'
          );
        }

        const result = await service.addContactAddress(contactId, addressData);
        return result;
      } catch (error) {
        logger.error('Failed to add contact address:', { error });
        return createErrorResult(
          error instanceof Error ? error.message : 'Failed to add contact address',
          IpcErrorCode.INTERNAL_ERROR,
          'Contact Add Contact Address'
        );
      }
    });
    registeredEvents.push('contact:addContactAddress');
  }
}

/**
 * Register contact lookup handlers (by email, phone, company)
 */
export function registerContactLookupHandlers(
  ipcMain: IpcMain,
  service: any,
  registeredEvents: string[]
): void {
  // Get by email
  if (typeof service.getByEmail === 'function') {
    ipcMain.handle('contact:getByEmail', async (_event, email: string) => {
      try {
        if (!email) {
          return createErrorResult(
            'Email is required',
            IpcErrorCode.VALIDATION_ERROR,
            'Contact Get By Email'
          );
        }

        const result = await service.getByEmail(email);
        return result;
      } catch (error) {
        logger.error('Failed to get contact by email:', { error });
        return createErrorResult(
          error instanceof Error ? error.message : 'Failed to get contact by email',
          IpcErrorCode.INTERNAL_ERROR,
          'Contact Get By Email'
        );
      }
    });
    registeredEvents.push('contact:getByEmail');
  }

  // Get by phone
  if (typeof service.getByPhone === 'function') {
    ipcMain.handle('contact:getByPhone', async (_event, phone: string) => {
      try {
        if (!phone) {
          return createErrorResult(
            'Phone number is required',
            IpcErrorCode.VALIDATION_ERROR,
            'Contact Get By Phone'
          );
        }

        const result = await service.getByPhone(phone);
        return result;
      } catch (error) {
        logger.error('Failed to get contact by phone:', { error });
        return createErrorResult(
          error instanceof Error ? error.message : 'Failed to get contact by phone',
          IpcErrorCode.INTERNAL_ERROR,
          'Contact Get By Phone'
        );
      }
    });
    registeredEvents.push('contact:getByPhone');
  }

  // Get by company
  if (typeof service.getByCompany === 'function') {
    ipcMain.handle('contact:getByCompany', async (_event, companyId: string) => {
      try {
        if (!companyId) {
          return createErrorResult(
            'Company ID is required',
            IpcErrorCode.VALIDATION_ERROR,
            'Contact Get By Company'
          );
        }

        const result = await service.getByCompany(companyId);
        return result;
      } catch (error) {
        logger.error('Failed to get contacts by company:', { error });
        return createErrorResult(
          error instanceof Error ? error.message : 'Failed to get contacts by company',
          IpcErrorCode.INTERNAL_ERROR,
          'Contact Get By Company'
        );
      }
    });
    registeredEvents.push('contact:getByCompany');
  }
}

/**
 * Register contact activity handlers
 */
export function registerContactActivityHandlers(
  ipcMain: IpcMain,
  service: any,
  registeredEvents: string[]
): void {
  // Update last contacted handler
  if (typeof service.updateLastContacted === 'function') {
    ipcMain.handle('contact:updateLastContacted', async (_event, id: string, date?: string) => {
      try {
        if (!id) {
          return createErrorResult(
            'Contact ID is required',
            IpcErrorCode.VALIDATION_ERROR,
            'Contact Update Last Contacted'
          );
        }

        const result = await service.updateLastContacted(id, date);
        return result;
      } catch (error) {
        logger.error('Failed to update last contacted:', { error });
        return createErrorResult(
          error instanceof Error ? error.message : 'Failed to update last contacted',
          IpcErrorCode.INTERNAL_ERROR,
          'Contact Update Last Contacted'
        );
      }
    });
    registeredEvents.push('contact:updateLastContacted');
  }

  // Get recent contacts
  if (typeof service.getRecent === 'function') {
    ipcMain.handle('contact:getRecent', async (_event, limit: number = 10) => {
      try {
        const validLimit = Math.max(1, Math.min(limit, 100));
        const result = await service.getRecent(validLimit);
        return result;
      } catch (error) {
        logger.error('Failed to get recent contacts:', { error });
        return createErrorResult(
          error instanceof Error ? error.message : 'Failed to get recent contacts',
          IpcErrorCode.INTERNAL_ERROR,
          'Contact Get Recent'
        );
      }
    });
    registeredEvents.push('contact:getRecent');
  }
}

/**
 * Create contact-specific handlers (main entry point)
 */
export function createContactSpecificHandlers(
  ipcMain: IpcMain,
  service: any
): string[] {
  const registeredEvents: string[] = [];

  // Register different categories of handlers
  registerContactMethodHandlers(ipcMain, service, registeredEvents);
  registerContactAddressHandlers(ipcMain, service, registeredEvents);
  registerContactLookupHandlers(ipcMain, service, registeredEvents);
  registerContactActivityHandlers(ipcMain, service, registeredEvents);

  return registeredEvents;
}