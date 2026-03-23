// SPDX-License-Identifier: EUPL-1.2
/**
 * System IPC Handlers using Factory Pattern
 * Migrated from unifiedHandlers.ts with Zod validation
 */
import { shell, app } from 'electron';
import * as path from 'path';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { DatabaseEncryptionService } from '../../../services/database/security/DatabaseEncryptionService';
import { paths } from '../../appSetup';

export function registerSystemHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // ===== OPEN EXTERNAL URL =====
  factory.register({
    channel: 'system:openExternal',
    schema: schemas.system.openExternal,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute
    handler: async (params) => {
      logger.debug('Opening external URL', {
        url: params.url,
      });

      try {
        await shell.openExternal(params.url);
        return { success: true, data: true };
      } catch (error) {
        logger.error('Failed to open external URL:', error as Error);
        throw new Error('Failed to open external URL');
      }
    },
  });

  // ===== SYSTEM READY CHECK =====
  factory.register({
    channel: 'kg:system:isReady',
    schema: undefined,
    handler: async () => {
      try {
        // Core services required for basic operation
        const coreServicesReady =
          !!services.kgEntityService &&
          !!services.kgRelationshipService &&
          !!services.kgSearchService;

        // All services status
        const serviceStatus = {
          entity: !!services.kgEntityService,
          relationship: !!services.kgRelationshipService,
          search: !!services.kgSearchService,
          intelligence: !!services.kgIntelligenceService,
          settings: !!services.kgSettingsService,
          user: !!services.kgUserService,
        };

        // Build available/unavailable service lists
        const availableServices: string[] = [];
        const unavailableServices: string[] = [];

        for (const [name, isAvailable] of Object.entries(serviceStatus)) {
          if (isAvailable) {
            availableServices.push(name);
          } else {
            unavailableServices.push(name);
          }
        }

        const totalServices = Object.keys(serviceStatus).length;
        const ready = availableServices.length === totalServices;

        return {
          success: true,
          data: {
            ready,
            coreServicesReady,
            availableServices,
            unavailableServices,
            totalServices,
            // Keep legacy services object for backward compatibility
            services: serviceStatus,
          },
        };
      } catch (error: any) {
        logger.error('kg:system:isReady error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  // ===== SUBSCRIBE TO CHANGES =====
  factory.register({
    channel: 'kg:subscribe',
    schema: undefined,
    handler: async (params: any) => {
      try {
        return {
          success: true,
          data: {
            subscriptionId: `sub_${Date.now()}`,
            entityType: params.entityType,
            relationshipType: params.relationshipType,
          },
        };
      } catch (error: any) {
        logger.error('kg:subscribe error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  // ===== UNSUBSCRIBE FROM CHANGES =====
  factory.register({
    channel: 'kg:unsubscribe',
    schema: undefined,
    handler: async (params: any) => {
      try {
        return {
          success: true,
          data: {
            unsubscribed: true,
            subscriptionId: params.subscriptionId,
            entityType: params.entityType,
          },
        };
      } catch (error: any) {
        logger.error('kg:unsubscribe error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  // ===== GET ENTITIES BY TYPE =====
  factory.register({
    channel: 'kg:entity:getByType',
    schema: schemas.system.entityGetByType,

    handler: async (params: any) => {
      try {
        if (!services.kgEntityService) {
          return { success: false, error: 'Entity service not available' };
        }

        const sortField = params.sort?.[0]?.field;
        const sortDirection = params.sort?.[0]?.direction;

        // For Company + contact_count sort, use a dedicated SQL query with JOIN
        // because EntityQueryBuilder can't sort by computed aggregates
        if (
          params.type === 'Company' &&
          sortField === 'contact_count' &&
          services.db &&
          !params.lightweight
        ) {
          const limit = params.limit || 5000;
          const offset = params.offset || 0;
          const dir =
            (sortDirection ?? 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

          const countSql = `
            SELECT COUNT(*) as total FROM entities
            WHERE type = 'Company' AND is_current = 1 AND deleted_at IS NULL
          `;
          const totalRow = (services.db as any).db
            .prepare(countSql)
            .get() as any;
          const total = totalRow?.total ?? 0;

          const sql = `
            SELECT e.*,
              COUNT(DISTINCT CASE
                WHEN r.relation_type = 'works_at' AND r.is_current = 1
                THEN r.from_entity_id
              END) as _contact_count
            FROM entities e
            LEFT JOIN relations r ON r.to_entity_id = e.id
            WHERE e.type = 'Company' AND e.is_current = 1 AND e.deleted_at IS NULL
            GROUP BY e.id
            ORDER BY _contact_count ${dir}, e.name ASC
            LIMIT ? OFFSET ?
          `;

          const rows = (services.db as any).db
            .prepare(sql)
            .all(limit, offset) as any[];

          const entities = rows.map((row: any) => ({
            ...row,
            properties:
              typeof row.properties === 'string'
                ? JSON.parse(row.properties || '{}')
                : row.properties || {},
          }));

          const { transformEntityToCompany } =
            await import('../../../services/transformers/entityToCompany.js');

          const transformedEntities = await Promise.all(
            entities.map(async (entity: any) => {
              return await transformEntityToCompany(
                entity,
                services.db! as any,
                entity._contact_count ?? 0
              );
            })
          );

          return {
            success: true,
            data: {
              entities: transformedEntities,
              total,
              limit,
              offset,
            },
          };
        }

        // Use the entity service search method to get entities by type
        const result = await services.kgEntityService.queryEntities(
          {
            type: params.type,
          },
          {
            limit: params.limit || 5000,
            offset: params.offset || 0,
            order_by: sortField,
            order_direction: sortDirection,
          }
        );

        // Transform Contact and Company entities to include camelCase properties
        // Skip hydration/transformation when lightweight=true (used by graph view)
        if (
          result.success &&
          result.data?.entities &&
          services.db &&
          !params.lightweight
        ) {
          if (params.type === 'Contact') {
            // Auto-hydrate contacts with emails/phones using batch hydration
            let entitiesToTransform = result.data.entities;
            if (services.contactHydrationService) {
              const hydrationResult =
                await services.contactHydrationService.hydrateContacts(
                  result.data.entities,
                  { gracefulFallback: true }
                );
              if (hydrationResult.success && hydrationResult.data) {
                entitiesToTransform = hydrationResult.data;
              }
            }

            const { transformEntityToContact } =
              await import('../../../services/transformers/entityToContact.js');

            const transformedEntities = await Promise.all(
              entitiesToTransform.map(async (entity: any) => {
                return await transformEntityToContact(
                  entity,
                  services.db! as any
                );
              })
            );

            return {
              success: true,
              data: {
                entities: transformedEntities,
                total: result.data.total,
                limit: result.data.limit,
                offset: result.data.offset,
              },
            };
          } else if (params.type === 'Company') {
            const { transformEntityToCompany } =
              await import('../../../services/transformers/entityToCompany.js');
            const { RelationRepository } =
              await import('../../../repositories/RelationRepository.js');

            // Batch-fetch company contact counts to avoid N+1
            const relationRepo = new RelationRepository(services.db!);
            const companyCountsMap =
              await relationRepo.batchCountRelatedEntities(
                result.data.entities.map((e: any) => e.id),
                'Contact'
              );

            const transformedEntities = await Promise.all(
              result.data.entities.map(async (entity: any) => {
                return await transformEntityToCompany(
                  entity,
                  services.db! as any,
                  companyCountsMap.get(entity.id) ?? 0
                );
              })
            );

            return {
              success: true,
              data: {
                entities: transformedEntities,
                total: result.data.total,
                limit: result.data.limit,
                offset: result.data.offset,
              },
            };
          }
        }

        return result;
      } catch (error: any) {
        logger.error('kg:entity:getByType error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  // ===== SYSTEM OPERATION =====
  factory.register({
    channel: 'kg:system:operation',
    schema: schemas.system.operation,
    handler: async (params: any) => {
      try {
        if (params.action === 'log') {
          logger.info('Frontend log:', params.data);
        }
        return { success: true, data: { action: params.action } };
      } catch (error: any) {
        logger.error('kg:system:operation error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  // ===== DEV: EXPORT PLAINTEXT DATABASE =====
  // Only available in development mode for debugging/inspection
  // Double-guard: both NODE_ENV check (build-time) and app.isPackaged (runtime).
  // app.isPackaged is false in `npm run dev` and true in any distributed build —
  // this is the authoritative Electron production check.
  if (process.env.NODE_ENV === 'development' && !app.isPackaged) {
    factory.register({
      channel: 'kg:system:exportPlaintextDb',
      schema: undefined,
      handler: async () => {
        try {
          const encryptionService = DatabaseEncryptionService.getInstance();
          await encryptionService.initialize();

          const sourcePath = paths.dbPath;
          const targetPath = path.join(
            path.dirname(sourcePath),
            `${path.basename(sourcePath, '.db')}.plaintext.db`
          );

          await encryptionService.exportToPlaintext(sourcePath, targetPath);
          logger.info('Plaintext database exported', { targetPath });
          return { success: true, data: { path: targetPath } };
        } catch (error: any) {
          logger.error('Failed to export plaintext database:', error);
          return { success: false, error: error.message };
        }
      },
    });
  }

  logger.info('✅ System handlers registered with factory pattern');
}
