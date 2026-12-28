// SPDX-License-Identifier: EUPL-1.2
/**
 * System IPC Handlers using Factory Pattern
 * Migrated from unifiedHandlers.ts with Zod validation
 */
import { shell, app } from 'electron';
import * as path from 'node:path';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { SystemHandlerServices } from './system-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { DatabaseEncryptionService } from '../../../services/database/security/DatabaseEncryptionService';
import { isCompany, isContact } from '../../../services/kg/entityType';
import { paths } from '../../appSetup';
import { readStorageStats } from './storageStats';
import { resetTestState, execTestSql } from './resetTestState';

/**
 * True only in an automated test run (unit/e2e) on an unpackaged build. Gates
 * the destructive `kg:system:resetTestState` channel so it can never exist in a
 * distributed build. Checked both at registration time and per call.
 */
function isTestEnvironment(): boolean {
  const env = process.env.NODE_ENV;
  const testEnv =
    env === 'test' || env === 'e2e' || process.env.TESTING === 'true';
  return testEnv && !app.isPackaged;
}

/**
 * Filter keys `buildGetByTypeFilter` knows how to forward to `queryEntities`.
 * Any other key in `params.filters` is IGNORED — and logged, because a
 * silently dropped filter widens the result set (the contacts-page company
 * filter shipped broken for exactly this reason).
 */
const FORWARDED_GETBYTYPE_FILTER_KEYS = new Set([
  'verification_stale',
  'verification_stale_before',
  'company_id',
  'known_personally',
]);

/**
 * Story 55.3: build the `queryEntities` FILTER arg for `kg:entity:getByType`.
 * The handler otherwise drops `params.filters`; each supported filter must be
 * explicitly forwarded (the generic `filters` bag is NOT auto-applied by
 * queryEntities). Extracted to keep the handler under the cognitive-complexity
 * budget.
 */
function buildGetByTypeFilter(params: any): Record<string, unknown> {
  const filter: Record<string, unknown> = { type: params.type };
  if (params.filters?.verification_stale === true) {
    filter.verification_stale = true;
    const before = params.filters.verification_stale_before;
    if (typeof before === 'string') {
      filter.verification_stale_before = before;
    }
  }
  // Contacts-page company filter (`?company=` URL param): contacts with a
  // works_at relation row to this company (see EntityQueryBuilder's
  // appendCompanyCondition for the exact semantics).
  const companyId = params.filters?.company_id;
  if (typeof companyId === 'string' && companyId.length > 0) {
    filter.company_id = companyId;
  }
  // Story 95.3: "People I know" — contacts the user marked "I know them".
  if (params.filters?.known_personally === true) {
    filter.known_personally = true;
  }
  for (const key of Object.keys(params.filters ?? {})) {
    if (!FORWARDED_GETBYTYPE_FILTER_KEYS.has(key)) {
      logger.warn(
        `kg:entity:getByType: unsupported filter key '${key}' ignored — not forwarded to queryEntities`
      );
    }
  }
  return filter;
}

export function registerSystemHandlers(
  factory: IPCHandlerFactory,
  services: SystemHandlerServices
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
  // NOTE: This is an intentional no-op acknowledgement, not a real per-client
  // subscription registry. Change notifications are NOT filtered per
  // subscription — every renderer window receives every `kg:change` broadcast
  // (see kgChangeBroadcast.ts) and filters locally by entity type in
  // UnifiedDataSubscriptionManager. This handler exists so the renderer's
  // subscribe/unsubscribe bookkeeping (reference counting per entity type)
  // has a backend call to await; the returned `subscriptionId` is a fixed
  // marker, not a real handle, and the renderer does not read it.
  factory.register({
    channel: 'kg:subscribe',
    schema: undefined,
    handler: async (params: any) => {
      try {
        return {
          success: true,
          data: {
            subscriptionId: 'noop',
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
  // NOTE: See kg:subscribe above — honest no-op, no server-side subscription
  // state to tear down. Change fan-out is global (kg:change broadcast) and
  // filtered client-side.
  factory.register({
    channel: 'kg:unsubscribe',
    schema: undefined,
    handler: async (params: any) => {
      try {
        return {
          success: true,
          data: {
            unsubscribed: true,
            subscriptionId: 'noop',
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
          isCompany(params) &&
          sortField === 'contact_count' &&
          services.db &&
          !params.lightweight
        ) {
          // Canonical IDatabaseAccess seam — hoisted to a local so the non-null
          // narrowing survives the awaits below (TS widens fields across await).
          const db = services.db;
          const limit = params.limit || 5000;
          const offset = params.offset || 0;
          const dir =
            (sortDirection ?? 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

          const countSql = `
            SELECT COUNT(*) as total FROM entities
            WHERE type = 'Company' AND is_current = 1 AND deleted_at IS NULL
          `;
          const totalRow = (await db.get(countSql)) as any;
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

          const rows = (await db.all(sql, [limit, offset])) as any[];

          const entities = rows.map((row: any) => ({
            ...row,
            properties:
              typeof row.properties === 'string'
                ? JSON.parse(row.properties || '{}')
                : row.properties || {},
          }));

          const transformedEntities = services.entityProjectionService
            ? await Promise.all(
                entities.map(async (entity: any) =>
                  services.entityProjectionService!.projectCompany(
                    entity,
                    entity._contact_count ?? 0
                  )
                )
              )
            : entities;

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
          buildGetByTypeFilter(params),
          {
            limit: params.limit || 5000,
            offset: params.offset || 0,
            order_by: sortField,
            order_direction: sortDirection,
          }
        );

        // Transform Contact and Company entities to frontend-ready shapes
        // Skip hydration/transformation when lightweight=true (used by graph view)
        if (
          result.success &&
          result.data?.entities &&
          services.entityProjectionService &&
          !params.lightweight
        ) {
          let transformedEntities: any[];
          // EntityService.queryEntities and EntityProjectionService.project*
          // now both consume the canonical KG Entity (src/types/kg/entity.types),
          // so no cast is needed (Phase 4 A1.1 — Entity-shape unification).
          if (isContact(params)) {
            transformedEntities =
              await services.entityProjectionService.projectContacts(
                result.data.entities
              );
          } else if (isCompany(params)) {
            transformedEntities =
              await services.entityProjectionService.projectCompanies(
                result.data.entities
              );
          } else {
            transformedEntities = result.data.entities;
          }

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

  // ===== OBSERVATION STORAGE GROWTH GUARD (Story 40.4) =====
  // Read-only: reports observations-table size vs total DB size and flags an
  // NFR3 breach (> 10%). No params; no writes; local SQLite only.
  factory.register({
    channel: 'kg:system:storageStats',
    schema: undefined,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async () => {
      try {
        if (!services.db) {
          return { success: false, error: 'Database not available' };
        }
        const data = readStorageStats(services.db.db);
        return { success: true, data };
      } catch (error: any) {
        logger.error('kg:system:storageStats error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  // ===== TEST-ONLY: RESET APP STATE (E2E worker-scoped fixture) =====
  // Wipes all KG data so a single long-lived Electron process can be reused
  // across e2e tests instead of relaunching per test. Preserves the
  // auto-provisioned `admin` User entity (and its onboarding-completed flag) so
  // the renderer never falls back to the onboarding flow after a reset.
  // Double-gated: registered only under NODE_ENV=test / TESTING=true on an
  // unpackaged build, and the handler re-checks at call time.
  if (isTestEnvironment()) {
    factory.register({
      channel: 'kg:system:resetTestState',
      schema: undefined,
      handler: async () => {
        if (!isTestEnvironment()) {
          return { success: false, error: 'resetTestState is test-only' };
        }
        if (!services.db) {
          return { success: false, error: 'Database not available' };
        }
        try {
          const data = resetTestState(services.db.db);
          // A worker-scoped e2e app reuses one process across tests, so clear
          // accumulated rate-limit counters too (a per-test relaunch used to).
          factory.clearRateLimits();
          return { success: true, data };
        } catch (error: any) {
          logger.error('kg:system:resetTestState error:', error);
          return { success: false, error: error.message };
        }
      },
    });
    logger.info('🧪 Test-only handler kg:system:resetTestState registered');

    // ===== TEST-ONLY: RAW SQL FOR E2E SEEDING =====
    // Satellite tables with no production write channel (ai_suggestions,
    // sync conflicts, ...) need deterministic e2e seeding. Opening a second
    // better-sqlite3 connection from the test harness is lock-prone and its
    // module resolution breaks on CI — seed through the app's own live
    // handle instead. Same double gate as resetTestState: registered only
    // under NODE_ENV=test / TESTING=true on an unpackaged build, re-checked
    // at call time; this channel must never ship to users.
    factory.register({
      channel: 'kg:system:execTestSql',
      schema: undefined,
      handler: async (params: any) => {
        if (!isTestEnvironment()) {
          return { success: false, error: 'execTestSql is test-only' };
        }
        if (!services.db) {
          return { success: false, error: 'Database not available' };
        }
        const { sql, params: sqlParams = [], mode = 'run' } = params ?? {};
        if (typeof sql !== 'string' || sql.trim() === '') {
          return { success: false, error: 'sql (non-empty string) required' };
        }
        try {
          const data = execTestSql(services.db.db, {
            sql,
            params: sqlParams,
            mode,
          });
          return { success: true, data };
        } catch (error: any) {
          logger.error('kg:system:execTestSql error:', error);
          return { success: false, error: error.message };
        }
      },
    });
    logger.info('🧪 Test-only handler kg:system:execTestSql registered');
  }

  logger.info('✅ System handlers registered with factory pattern');
}
