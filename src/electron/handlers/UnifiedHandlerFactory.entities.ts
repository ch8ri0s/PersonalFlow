/**
 * Entity-specific handler creators for UnifiedHandlerFactory
 * Extracted to reduce file complexity
 */

import { IpcMain } from 'electron';
import { createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';
import { logger } from '../../utils/logger';

/**
 * Create tag-specific handlers for entities that support tagging
 */
export function createTagHandlers(
  ipcMain: IpcMain,
  service: any,
  entityName: string,
  eventPrefix: string
): string[] {
  const registeredEvents: string[] = [];

  // Add tags handler (only if service has the method)
  if (typeof service.addTag === 'function') {
    ipcMain.handle(`${eventPrefix}:addTag`, async (_event, id: string, tags: string[]) => {
    try {
      if (!id || !tags || !Array.isArray(tags)) {
        return createErrorResult(
          'ID and tags array are required',
          IpcErrorCode.VALIDATION_ERROR,
          `${entityName} Add Tags`
        );
      }

      const result = await service.addTags(id, tags);
      return result;
    } catch (error) {
      logger.error(`Failed to add tags to ${entityName}:`, { error });
      return createErrorResult(
        error instanceof Error ? error.message : 'Failed to add tags',
        IpcErrorCode.INTERNAL_ERROR,
        `${entityName} Add Tags`
      );
    }
    });
    registeredEvents.push(`${eventPrefix}:addTag`);
  }

  // Remove tags handler (only if service has the method)
  if (typeof service.removeTag === 'function') {
    ipcMain.handle(`${eventPrefix}:removeTag`, async (_event, id: string, tags: string[]) => {
    try {
      if (!id || !tags || !Array.isArray(tags)) {
        return createErrorResult(
          'ID and tags array are required',
          IpcErrorCode.VALIDATION_ERROR,
          `${entityName} Remove Tags`
        );
      }

      const result = await service.removeTags(id, tags);
      return result;
    } catch (error) {
      logger.error(`Failed to remove tags from ${entityName}:`, { error });
      return createErrorResult(
        error instanceof Error ? error.message : 'Failed to remove tags',
        IpcErrorCode.INTERNAL_ERROR,
        `${entityName} Remove Tags`
      );
    }
    });
    registeredEvents.push(`${eventPrefix}:removeTag`);
  }

  // Get tags handler (check for getTags or getContactTags as fallback)
  if (typeof service.getTags === 'function' || typeof service.getContactTags === 'function') {
    ipcMain.handle(`${eventPrefix}:getTags`, async (_event, id: string) => {
    try {
      if (!id) {
        return createErrorResult(
          'ID is required',
          IpcErrorCode.VALIDATION_ERROR,
          `${entityName} Get Tags`
        );
      }

      // Use getTags if available, otherwise fall back to getContactTags
      const result = service.getTags ? await service.getTags(id) : await service.getContactTags(id);
      return result;
    } catch (error) {
      logger.error(`Failed to get tags for ${entityName}:`, { error });
      return createErrorResult(
        error instanceof Error ? error.message : 'Failed to get tags',
        IpcErrorCode.INTERNAL_ERROR,
        `${entityName} Get Tags`
      );
    }
    });
    registeredEvents.push(`${eventPrefix}:getTags`);
  }

  // Update tags handler (only if service has the method)
  if (typeof service.updateTags === 'function') {
    ipcMain.handle(`${eventPrefix}:updateTags`, async (_event, id: string, tags: string[]) => {
    try {
      if (!id || !tags || !Array.isArray(tags)) {
        return createErrorResult(
          'ID and tags array are required',
          IpcErrorCode.VALIDATION_ERROR,
          `${entityName} Update Tags`
        );
      }

      const result = await service.updateTags(id, tags);
      return result;
    } catch (error) {
      logger.error(`Failed to update tags for ${entityName}:`, { error });
      return createErrorResult(
        error instanceof Error ? error.message : 'Failed to update tags',
        IpcErrorCode.INTERNAL_ERROR,
        `${entityName} Update Tags`
      );
    }
    });
    registeredEvents.push(`${eventPrefix}:updateTags`);
  }

  return registeredEvents;
}

/**
 * Create search handler for entities
 */
export function createSearchHandler(
  ipcMain: IpcMain,
  service: any,
  entityName: string,
  eventPrefix: string
): string {
  const eventName = `${eventPrefix}:search`;

  // Only register if service has search method
  if (typeof service.search === 'function') {
    ipcMain.handle(eventName, async (_event, query: string) => {
    try {
      if (!query || typeof query !== 'string') {
        return createErrorResult(
          'Search query is required',
          IpcErrorCode.VALIDATION_ERROR,
          `${entityName} Search`
        );
      }

      const result = await service.search(query);
      return result;
    } catch (error) {
      logger.error(`Failed to search ${entityName}:`, { error });
      return createErrorResult(
        error instanceof Error ? error.message : 'Search failed',
        IpcErrorCode.INTERNAL_ERROR,
        `${entityName} Search`
      );
    }
    });

    return eventName;
  }

  return '';
}

/**
 * Create contact-specific handlers
 */
export function createContactSpecificHandlers(
  ipcMain: IpcMain,
  service: any
): string[] {
  const registeredEvents: string[] = [];

  // Add contact method handler (only if service has the method)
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

  // Get contact methods handler (only if service has the method)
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

  // Add contact address handler (only if service has the method)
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

  // Update last contacted handler (only if service has the method)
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

  // Get recent contacts (only if service has the method)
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

  // Get by email (only if service has the method)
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

  // Get by phone (only if service has the method)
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

  // Get by company (only if service has the method)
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

  return registeredEvents;
}