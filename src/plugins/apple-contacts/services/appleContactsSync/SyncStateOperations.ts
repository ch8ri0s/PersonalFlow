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
import type { SyncStatusRepository } from '../../../../services/kg/sync/SyncStatusRepository';
import type { ContactSourceRecordRepository } from '../../../../repositories/ContactSourceRecordRepository';
import type { SyncCursorStore } from '../../../../repositories/SyncCursorStore';
import { APPLE_SOURCE_CONNECTOR } from '../../sync/AppleLocalStore';
import type { AppleIdentMapStore } from '../../sync/AppleIdentMapStore';
import { logger } from '../../../../utils/logger';

/**
 * Structural pick of `SyncConflictRepository` (Story 53.7 Task 7.1) — never a
 * concrete import, so unit tests inject a plain fake (same pattern as
 * `ContactHydrationPort` in `AppleContactsWriteBack.ts`). Only `listOpen` is
 * needed to mark an ident's engine-backed sync state as `'conflict'`.
 */
export interface SyncConflictLookupPort {
  listOpen(filter?: { source?: string }): Array<{ ident: string }>;
}

/** Dependencies required by sync-state operations */
export interface SyncStateOperationsDeps {
  entityService: EntityService;
  relationshipService: RelationshipService;
  transactionManager: TransactionManager;
  syncStateRepo: AppleSyncStateRepository;
  settingsService?: SettingsService;
  /**
   * Story 53.6 Patch F (AC6): the engine's own operational state, cleared
   * ALONGSIDE the legacy `apple_sync_state` rows so reset/disconnect
   * actually resets post-cutover state instead of leaving `sync_status`,
   * the token, the ident-rekey map, and the apple `contact_source_records`
   * to resurrect or mis-key the next engine run. Optional so pre-53.6
   * callers/tests that don't wire these keep working unchanged.
   *
   * Story 53.7 Task 7.1: `sourceRecordRepo` and `syncConflictRepo` also back
   * `getSyncStates()`'s truthful readout (see below) — the engine no longer
   * writes `apple_sync_state`, so that table can't answer "what did the
   * engine actually sync" any more.
   */
  syncStatusRepo?: SyncStatusRepository;
  sourceRecordRepo?: ContactSourceRecordRepository;
  /** Story 54.0 AC8: source-scoped cursor store, replacing the old
   * per-connector `AppleSyncTokenStore` this field used to hold. */
  cursorStore?: SyncCursorStore;
  identMapStore?: AppleIdentMapStore;
  syncConflictRepo?: SyncConflictLookupPort;
}

/**
 * Story 53.6 Patch F (AC6): clear every piece of engine-owned Apple sync
 * state — `sync_status` rows for `source = 'apple'`, the apple
 * `contact_source_records`, the persisted history token, and the ident-rekey
 * map. Shared by `resetAllImports` and `clearSyncStateOnDisconnect` so both
 * "reset" paths actually reset the engine, not just the legacy
 * `apple_sync_state` table. A no-op for any dep not supplied (pre-53.6
 * callers/tests).
 */
async function clearEngineState(deps: SyncStateOperationsDeps): Promise<void> {
  if (deps.syncStatusRepo) {
    for (const row of deps.syncStatusRepo.getBySource('apple')) {
      deps.syncStatusRepo.deleteRow('apple', row.ident);
    }
  }
  deps.sourceRecordRepo?.deleteBySourceConnector('apple');
  // `cursorStore.clear()` is synchronous -- calling it directly (rather than
  // wrapping it in `Promise.allSettled`) lets a DB error propagate instead of
  // being swallowed as a settled rejection.
  deps.cursorStore?.clear(APPLE_SOURCE_CONNECTOR);
  await deps.identMapStore?.clear();
}

/**
 * Coerce a source record's `updatedAt` into a valid `Date` for the
 * last-synced sort below. `updatedAt` is typed `number` on
 * `ContactSourceRecordRepository`, but that's not runtime-guaranteed — a
 * null/undefined/garbage value from a stale or hand-edited row produces
 * `new Date(NaN)`, whose `.getTime()` is `NaN`. A `NaN` comparator result
 * makes `Array#sort` ordering unspecified (P8): the sync-states list would
 * shuffle non-deterministically instead of failing loudly. Falls back to
 * the epoch so such rows sort as "oldest" deterministically.
 */
function toSyncedDate(updatedAt: unknown): Date {
  const date = new Date(updatedAt as number);
  return Number.isNaN(date.getTime()) ? new Date(0) : date;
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
 * Get all sync states — the engine's OWN state (Story 53.7 Task 7.1), not the
 * legacy `apple_sync_state` table. The cutover engine (Story 53.6) never
 * writes `apple_sync_state`, so the old `syncStateRepo.findAll()` read a
 * table that was frozen at whatever it held pre-cutover — a stale/empty
 * readout on any post-cutover install.
 *
 * Truthful source: `contact_source_records` (connector='apple', Story 52.1's
 * raw layer) is the engine's per-contact "I have synced this ident" record —
 * `ident` there is the SAME value `sync_status.ident`/`SyncConnector.ident`
 * use (both are `record.remoteId`, the per-container Apple identifier; see
 * `AppleLocalStore`). `last_synced` uses the source record's own
 * `updated_at` (last successful capture/write for THAT contact) rather than
 * a single connector-wide timestamp, so per-row recency stays meaningful.
 * `sync_status` is `'conflict'` when `sync_conflicts` (Story 53.2) has an
 * OPEN row for the ident, else `'synced'` — the engine doesn't track a
 * separate per-item 'pending'/'error' state the way the legacy table did.
 * `sync_direction` is always `'bidirectional'`: the engine syncs both ways
 * by design: there's no separate per-item direction to report.
 *
 * `sourceRecordRepo`/`syncConflictRepo` are optional (pre-53.6 tests that
 * don't wire the engine deps) — absent `sourceRecordRepo` degrades to an
 * empty list rather than falling back to the dead legacy table.
 */
export async function getSyncStates(
  deps: SyncStateOperationsDeps,
  filter?: {
    status?: string;
    direction?: string;
  }
): Promise<ServiceResult<SyncState[]>> {
  try {
    if (!deps.sourceRecordRepo) {
      return { success: true, data: [] };
    }

    const sourceRecords = deps.sourceRecordRepo
      .getBySourceConnector('apple')
      .filter((r) => r.remoteId !== null);

    const openConflictIdents = new Set(
      (deps.syncConflictRepo?.listOpen({ source: 'apple' }) ?? []).map(
        (c) => c.ident
      )
    );

    const entityIds = [...new Set(sourceRecords.map((r) => r.entityId))];
    const entitiesResult =
      entityIds.length > 0
        ? await deps.entityService.getEntitiesByIds(entityIds)
        : { success: true as const, data: [] };
    const nameByEntityId = new Map(
      (entitiesResult.success && entitiesResult.data
        ? entitiesResult.data
        : []
      ).map((e) => [e.id, e.name])
    );

    let states: SyncState[] = sourceRecords.map((r) => ({
      id: r.id,
      contact_id: r.entityId,
      contact_name: nameByEntityId.get(r.entityId) ?? null,
      apple_identifier: r.remoteId as string,
      last_synced: toSyncedDate(r.updatedAt),
      sync_status: openConflictIdents.has(r.remoteId as string)
        ? 'conflict'
        : 'synced',
      sync_direction: 'bidirectional',
      metadata: {},
    }));

    if (filter?.status) {
      states = states.filter((s) => s.sync_status === filter.status);
    }
    if (filter?.direction && filter.direction !== 'bidirectional') {
      states = [];
    }

    states.sort((a, b) => b.last_synced.getTime() - a.last_synced.getTime());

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

/**
 * True when this contact is an Apple-only import that reset may soft-delete.
 *
 * After merge re-homes the loser's `apple` row onto the survivor (#887),
 * a LinkedIn/Gmail/manual contact that absorbed an Apple card still has an
 * apple source record. Reset must unlink that card (via
 * `deleteBySourceConnector`) without deleting the surviving CRM contact.
 * A missing/unwired `getByEntity` keeps the pre-#887 "delete every apple
 * id" behaviour so incomplete test fakes stay apple-only. A read that
 * throws fails closed (do not delete).
 */
function isAppleOnlyImport(
  deps: SyncStateOperationsDeps,
  entityId: string
): boolean {
  const repo = deps.sourceRecordRepo;
  if (!repo || typeof repo.getByEntity !== 'function') return true;
  try {
    const records = repo.getByEntity(entityId);
    if (records.length === 0) return true;
    return records.every((record) => record.connector === 'apple');
  } catch {
    return false;
  }
}

/**
 * Contact IDs a full Apple-import reset must soft-delete.
 *
 * Post-cutover (Story 53.6) the engine never writes `apple_sync_state`.
 * `getSyncStates()` already reads `contact_source_records` (Story 53.7
 * Task 7.1); reset must use the same source or it soft-deletes nothing,
 * reports success, then `clearEngineState` wipes the mapping and the next
 * sync re-creates every Apple contact as a duplicate.
 *
 * Mixed-source contacts (apple + any other connector) are unlinked, not
 * deleted — they are CRM contacts that happen to carry an Apple card.
 */
function collectResetContactIds(
  deps: SyncStateOperationsDeps,
  legacyContactIds: string[]
): string[] {
  const engineIds =
    deps.sourceRecordRepo
      ?.getBySourceConnector('apple')
      .map((record) => record.entityId)
      .filter((id): id is string => Boolean(id)) ?? [];
  return [...new Set([...legacyContactIds, ...engineIds])].filter((id) =>
    isAppleOnlyImport(deps, id)
  );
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
      const legacyContactIds = await deps.syncStateRepo.deleteAll();
      const contactIds = collectResetContactIds(deps, legacyContactIds);
      const companyIds =
        contactIds.length > 0
          ? await collectLinkedCompanyIds(deps, contactIds)
          : new Set<string>();

      // Drop apple source records BEFORE soft-deleting contacts. The
      // write-back tap tombstones any remaining `apple` row on `deleted`
      // and the engine then `DELETE_REMOTE`s the live Apple card. Reset
      // must only remove PersonalFLOW copies, not the user's address book.
      // Collect reset IDs from source records (if you do) before this call.
      deps.sourceRecordRepo?.deleteBySourceConnector('apple');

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

      // Story 53.6 Patch F (AC6): also clear the engine's own state, or a
      // "reset" leaves sync_status/token/ident-map/apple source records to
      // resurrect or mis-key the next engine run.
      await clearEngineState(deps);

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

  // Story 53.6 Patch F (AC6): also clear the engine's own state — disconnect
  // must forget sync_status/token/ident-map/apple source records too, or a
  // later reconnect resumes against stale engine bookkeeping.
  await clearEngineState(deps);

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
