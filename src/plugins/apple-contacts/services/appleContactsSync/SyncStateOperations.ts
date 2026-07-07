// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple Contacts Sync-State Operations
 *
 * Extracted from AppleContactsSyncService.ts for module decomposition.
 * Handles sync-state persistence (via AppleSyncStateRepository), orphan-company
 * cleanup (via RelationshipService), and full import reset.
 *
 * Behaviour is preserved verbatim from the original facade methods; only the
 * service-instance state access has been threaded through an explicit deps
 * object so the logic lives outside the god file.
 */

import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { EntityService } from '../../../../services/kg/EntityService.types';
import type { RelationshipService } from '../../../../services/kg/RelationshipService.types';
import type { TransactionManager } from '../../../../services/kg/TransactionManager';
import type { SettingsService } from '../../../../services/kg/SettingsService';
import type { SyncState } from '../../../../types/sync';
import type { AppleSyncStateRepository } from '../../repositories/AppleSyncStateRepository';
import { logger } from '../../../../utils/logger';

/** Dependencies required by sync-state operations */
export interface SyncStateOperationsDeps {
  entityService: EntityService;
  relationshipService: RelationshipService;
  transactionManager: TransactionManager;
  syncStateRepo: AppleSyncStateRepository;
  settingsService?: SettingsService;
}

/**
 * Get sync state by Apple identifier using repository.
 * ARCHITECTURE: Uses AppleSyncStateRepository for abstraction.
 */
export async function getSyncStateByAppleId(
  deps: SyncStateOperationsDeps,
  appleId: string
): Promise<SyncState | null> {
  try {
    return await deps.syncStateRepo.findByAppleId(appleId);
  } catch (error) {
    logger.error('Get sync state error:', error as Error);
    return null;
  }
}

/**
 * Save sync state using repository.
 * ARCHITECTURE: Uses AppleSyncStateRepository for abstraction.
 * See: /docs/architecture-decisions/ADR-003-apple-sync-state-storage.md
 */
export async function saveSyncState(
  deps: SyncStateOperationsDeps,
  state: SyncState
): Promise<void> {
  await deps.syncStateRepo.save(state);
}

/**
 * Get all sync states using repository.
 * ARCHITECTURE: Uses AppleSyncStateRepository for abstraction.
 */
export async function getSyncStates(
  deps: SyncStateOperationsDeps,
  filter?: {
    status?: string;
    direction?: string;
  }
): Promise<ServiceResult<SyncState[]>> {
  try {
    const filterTyped = filter as {
      status?: 'pending' | 'synced' | 'conflict' | 'error';
      direction?: 'to_apple' | 'from_apple' | 'bidirectional';
    };

    const states = await deps.syncStateRepo.findAll(filterTyped);

    return {
      success: true,
      data: states,
    };
  } catch (error) {
    logger.error('Get sync states error:', error as Error);
    return {
      success: false,
      error: (error as Error).message,
    };
  }
}

/**
 * Collect company IDs linked to contacts via works_at relations.
 * Delegates to RelationshipService so the chunked-IN query stays inside
 * the repository layer instead of bypassing it with raw SQL.
 */
async function collectLinkedCompanyIds(
  deps: SyncStateOperationsDeps,
  contactIds: string[]
): Promise<Set<string>> {
  const result = await deps.relationshipService.findToEntityIdsByFromIds(
    contactIds,
    'works_at'
  );
  return new Set(result.success && result.data ? result.data : []);
}

/**
 * Find and delete orphan companies with no active works_at relations.
 * Delegates to RelationshipService for the orphan-detection query so the
 * chunked-IN logic lives in the repository layer.
 */
async function deleteOrphanCompanies(
  deps: SyncStateOperationsDeps,
  companyIds: Set<string>
): Promise<number> {
  if (companyIds.size === 0) return 0;
  const orphanResult = await deps.relationshipService.findOrphanedEntityIds(
    [...companyIds],
    'works_at'
  );
  const orphanIds =
    orphanResult.success && orphanResult.data ? orphanResult.data : [];

  let count = 0;
  for (const id of orphanIds) {
    const r = await deps.entityService.deleteEntity(id).catch(() => null);
    if (r?.success) count++;
  }
  return count;
}

/** Reset all Apple Contacts imports: soft-deletes entities, orphan companies, and clears sync states. */
export async function resetAllImports(deps: SyncStateOperationsDeps): Promise<
  ServiceResult<{
    count: number;
    deleted_contacts: number;
    deleted_sync_states: number;
    deleted_orphan_companies: number;
  }>
> {
  try {
    return await deps.transactionManager.withTransaction(async () => {
      const contactIds = await deps.syncStateRepo.deleteAll();
      const companyIds =
        contactIds.length > 0
          ? await collectLinkedCompanyIds(deps, contactIds)
          : new Set<string>();

      // Soft-delete contact entities (cascades relations)
      let deleted_contacts = 0;
      for (const id of contactIds) {
        const r = await deps.entityService.deleteEntity(id).catch(() => null);
        if (r?.success) deleted_contacts++;
      }

      const deleted_orphan_companies =
        companyIds.size > 0 ? await deleteOrphanCompanies(deps, companyIds) : 0;

      // Clear import-related settings
      if (deps.settingsService) {
        const settingsService = deps.settingsService;
        const clear = (key: string) =>
          settingsService.setSetting({
            key,
            value: null,
            category: 'integrations',
          });
        await Promise.allSettled([
          clear('macContacts.lastImportAt'),
          clear('macContacts.lastImportStats'),
        ]);
      }
      const count = deleted_contacts + deleted_orphan_companies;
      logger.info('Apple Contacts import reset', {
        deleted_contacts,
        deleted_orphan_companies,
        sync_states: contactIds.length,
        count,
      });
      return {
        success: true as const,
        data: {
          count,
          deleted_contacts,
          deleted_sync_states: contactIds.length,
          deleted_orphan_companies,
        },
      };
    });
  } catch (error) {
    logger.error('Failed to reset Apple Contacts imports:', {
      error: error as Error,
    });
    return { success: false, error: (error as Error).message };
  }
}

/**
 * Delete all `apple_sync_state` rows and reset import-related settings for
 * app-level disconnect. Unlike resetAllImports(), this does NOT soft-delete
 * contact entities or orphan companies — disconnect only forgets sync
 * bookkeeping and import UI state; contacts stay in the Knowledge Graph.
 */
export async function clearSyncStateOnDisconnect(
  deps: SyncStateOperationsDeps
): Promise<void> {
  await deps.syncStateRepo.deleteAll();

  if (!deps.settingsService) return;
  const settingsService = deps.settingsService;
  const clear = (key: string, value: unknown) =>
    settingsService.setSetting({ key, value, category: 'integrations' });
  await Promise.allSettled([
    clear('macContacts.lastImportAt', null),
    clear('macContacts.lastImportStats', null),
    clear('macContacts.importDismissed', false),
  ]);
}

/**
 * Delete sync state using repository.
 * ARCHITECTURE: Uses AppleSyncStateRepository for abstraction.
 */
export async function deleteSyncState(
  deps: SyncStateOperationsDeps,
  syncStateId: string
): Promise<ServiceResult<void>> {
  try {
    await deps.syncStateRepo.delete(syncStateId);

    return { success: true };
  } catch (error) {
    logger.error('Delete sync state error:', error as Error);
    return {
      success: false,
      error: (error as Error).message,
    };
  }
}
