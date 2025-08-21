/**
 * Contact CRUD Operations Handler
 * Handles create, read, update, delete operations for contacts
 */
import { IpcMain } from 'electron';
import { logger } from '../../../utils/logger';
import { Services } from '../../../types/serviceManager';
import {
  UnifiedHandlerFactory as HandlerFactory,
  EntityConfig,
} from '../UnifiedHandlerFactory';
import { validateContact } from '../../../utils/validation';
import { createEntityRateLimiters } from '../middlewares/sharedMiddlewares';
import ContactCreateOrchestrator from '../../../services/contact/ContactCreateOrchestrator';
import { loggingMiddleware } from '../middlewares/contactMiddlewares';
import { contactValidationMiddlewares } from '../middlewares/contactValidationMiddlewares';
import { ExtendedContactService } from './types';
import { ContactFilter } from '../../../types/services';
import { ContactEvents } from '../../../contracts/contacts';

export const CRUD_EVENTS = {
  CREATE: ContactEvents.create,
  UPDATE: ContactEvents.update,
  DELETE: ContactEvents.delete,
  GET_ALL: ContactEvents.getAll,
  GET_RECENT: 'contact:getRecent',
  GET_BY_ID: ContactEvents.getById,
  GET_BY_USER: 'contact:getByUser',
  GET_BY_ORG: 'contact:getByOrg',
};

export function registerCrudHandlers(
  ipcMain: IpcMain,
  services: Services
): { events: string[]; config: EntityConfig } {
  const registeredEvents: string[] = [];
  const extendedContactService =
    services.contactService as ExtendedContactService;

  // Per-entity rate limiters for contacts
  const contactRL = createEntityRateLimiters('contact');

  // Enhanced Configuration for contact entity with middleware support
  const contactCrudConfig: EntityConfig = {
    entityName: 'Contact',
    eventPrefix: 'contact',
    requiredCreateFields: ['first_name', 'last_name'],
    validateCreate: (data) => validateContact(data).isValid,
    validateUpdate: (_data) => true, // Modern schema validation handled by service
    service: extendedContactService,
    enableMetrics: true,
    middleware: [
      // Argument validation based on operation
      async (context, next) => {
        const validationMiddleware =
          contactValidationMiddlewares[
            context.operation as keyof typeof contactValidationMiddlewares
          ];
        if (validationMiddleware) {
          return await validationMiddleware(context, next);
        }
        return await next();
      },
      // Per-entity create/ops rate limits
      async (context, next) =>
        context.operation === 'create'
          ? contactRL.createMiddleware(context, next)
          : contactRL.opsMiddleware(context, next),
      // Pre-create AI orchestration
      async (context, next) => {
        if (context.operation === 'create') {
          const [data] = context.args as any[];
          if (data && typeof data === 'object') {
            try {
              context.args[0] = await ContactCreateOrchestrator.runPreCreate(
                data,
                services
              );
            } catch (error) {
              logger.warn(
                'ContactCreateOrchestrator.runPreCreate failed, proceeding with original data',
                {
                  error: error instanceof Error ? error.message : String(error),
                }
              );
              // Continue with original data if orchestrator fails
            }
          }
        }
        return await next();
      },
      // Post-create AI orchestration (non-blocking)
      async (context, next) => {
        const result = await next();
        if (context.operation === 'create' && result?.success && result.data) {
          // Fire-and-forget
          void ContactCreateOrchestrator.runPostCreate(result.data, services);
        }
        return result;
      },
      loggingMiddleware,
    ],
  };

  // CORE CRUD OPERATIONS
  const crudEvents = HandlerFactory.createCrudHandlers(
    ipcMain,
    extendedContactService,
    contactCrudConfig
  );
  registeredEvents.push(...crudEvents);

  // GET_BY_USER handler
  const getByUserEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    CRUD_EVENTS.GET_BY_USER,
    (userId: string, filters?: ContactFilter) => {
      const userFilters = { ...filters, user_id: userId };
      return extendedContactService.getAll(userFilters);
    },
    {
      context: 'Contact Handler',
      operation: 'Get Contacts By User',
      requiredParams: ['userId'],
    }
  );
  registeredEvents.push(getByUserEvent);

  // GET_BY_ORG handler
  const getByOrgEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    CRUD_EVENTS.GET_BY_ORG,
    (orgId: string, filters?: ContactFilter) => {
      const orgFilters = { ...filters, org_id: orgId };
      return extendedContactService.getAll(orgFilters);
    },
    {
      context: 'Contact Handler',
      operation: 'Get Contacts By Organization',
      requiredParams: ['orgId'],
    }
  );
  registeredEvents.push(getByOrgEvent);

  // GET_RECENT handler
  const getRecentEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    CRUD_EVENTS.GET_RECENT,
    contactRL.withOps(async (limit: number = 10, filters?: ContactFilter) => {
      const recentFilters: ContactFilter = {
        ...filters,
        sort: 'updated_at',
        order: 'DESC' as const,
        limit: Math.max(1, Math.min(limit, 50)),
      };
      const contactsResult = await extendedContactService.getAll(recentFilters);
      if (!contactsResult.success || !contactsResult.data) {
        logger.error('Failed to get recent contacts:', { error: contactsResult.error });
        return [];
      }

      const contacts = contactsResult.data;
      logger.info('Recent contacts retrieved:', {
        requestedLimit: limit,
        actualReturned: contacts.length,
      });
      return contacts;
    }),
    {
      context: 'Contact Handler',
      operation: 'Get Recent Contacts',
    }
  );
  registeredEvents.push(getRecentEvent);

  // Hook embeddings on CRUD operations (best-effort)
  try {
    const {
      EmbeddingCoordinator,
    } = require('../../services/EmbeddingCoordinator');

    // Patch create to upsert embeddings post-create
    const originalCreate = extendedContactService.create?.bind(
      extendedContactService
    );
    if (originalCreate) {
      extendedContactService.create = async (data: any) => {
        const res = await originalCreate(data);
        if (res?.success && res.data) {
          // Embeddings (best-effort)
          void EmbeddingCoordinator.upsertForContact(res.data);
          // Link contact to company if company_id is present (best-effort)
          try {
            const companyService = (services as any).companyService;
            if (companyService && res.data.company_id) {
              void companyService.linkContactToCompany(
                res.data.id,
                res.data.company_id,
                {
                  role: (res.data as any).job_title,
                  isPrimary: true,
                  detectionMethod: 'email_domain',
                }
              );
            }
          } catch (_e) {
            // ignore linking failures
          }
        }
        return res;
      };
    }

    // Patch update to refresh embeddings
    const originalUpdate = extendedContactService.update?.bind(
      extendedContactService
    );
    if (originalUpdate) {
      extendedContactService.update = async (id: string, updates: any) => {
        const res = await originalUpdate(id, updates);
        if (res?.success) {
          const getRes = await extendedContactService.getById?.(id as any);
          if (getRes?.success && getRes.data) {
            // Embeddings
            void EmbeddingCoordinator.upsertForContact(getRes.data);
            // Company linking if company_id was set/changed
            try {
              const companyService = (services as any).companyService;
              const companyId =
                updates?.company_id || (getRes.data as any).company_id;
              if (companyService && companyId) {
                void companyService.linkContactToCompany(id, companyId, {
                  role: (getRes.data as any).job_title,
                  isPrimary: true,
                  detectionMethod: 'email_domain',
                });
              }
            } catch (_e) {
              // ignore linking failures
            }
          }
        }
        return res;
      };
    }

    // Patch delete to remove embeddings
    const originalDelete = extendedContactService.delete?.bind(
      extendedContactService
    );
    if (originalDelete) {
      extendedContactService.delete = async (id: string) => {
        const res = await originalDelete(id);
        if (res?.success) void EmbeddingCoordinator.removeForContact(id);
        return res;
      };
    }
  } catch (_e) {
    // ignore; embeddings optional
  }

  return { events: registeredEvents, config: contactCrudConfig };
}
