// SPDX-License-Identifier: EUPL-1.2
/**
 * `company:deleteOrphans` IPC handler — find Company entities with no
 * active relationships and (optionally) hard-delete them. Supports a
 * dry-run mode that returns up to 20 names for preview.
 *
 * Phase 2.2a split — extracted from companyHandlers.ts.
 */
import { IPCHandlerFactory, allServices } from '../../ipcHandlerFactory';
import type { CompanyHandlerServices } from '../company-services.types';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';
import type { Entity } from '../../../../types/kg';

export function registerCompanyMaintenanceHandlers(
  factory: IPCHandlerFactory,
  services: CompanyHandlerServices
): void {
  factory.register({
    channel: 'company:deleteOrphans',
    schema: schemas.company.deleteOrphans,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    requires: {
      service: () =>
        allServices({
          kgRelationshipService: services.kgRelationshipService,
          kgEntityService: services.kgEntityService,
        }),
      error: 'Required services not available',
    },
    handler: async (
      params: { dry_run?: boolean },
      _event,
      _context,
      { kgRelationshipService, kgEntityService }
    ) => {
      logger.info('Delete orphan companies requested', {
        dry_run: params.dry_run,
      });

      const orphansResult =
        await kgRelationshipService.findOrphanedEntities('Company');

      if (!orphansResult.success || !orphansResult.data) {
        return {
          success: false,
          error: orphansResult.error || 'Failed to find orphaned companies',
        };
      }

      const orphans = orphansResult.data;

      if (params.dry_run) {
        return {
          success: true,
          data: {
            count: orphans.length,
            companies: orphans.slice(0, 20).map((c: Entity) => ({
              id: c.id,
              name: c.name || c.properties?.name || 'Unknown',
            })),
            deleted: 0,
            errors: undefined as string[] | undefined,
          },
        };
      }

      let deleted = 0;
      const errors: string[] = [];

      // Sequential on purpose: each delete broadcasts and writes its own audit
      // trail, and a per-orphan try/catch collects errors without aborting the
      // rest. Orphan cleanup is a rare manual action, so latency does not matter.
      for (const orphan of orphans) {
        try {
          const deleteResult = await kgEntityService.deleteEntity(orphan.id); // NOSONAR S9382
          if (deleteResult.success) {
            deleted++;
          } else {
            errors.push(
              `Failed to delete ${orphan.name || orphan.id}: ${deleteResult.error}`
            );
          }
        } catch (err) {
          errors.push(
            `Error deleting ${orphan.name || orphan.id}: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }

      logger.info('Orphan companies deleted', {
        found: orphans.length,
        deleted,
        errors: errors.length,
      });

      return {
        success: true,
        data: {
          count: orphans.length,
          companies: [],
          deleted,
          errors: errors.length > 0 ? errors : undefined,
        },
      };
    },
  });
}
