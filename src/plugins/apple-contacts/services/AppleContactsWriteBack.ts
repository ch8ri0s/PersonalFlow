// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple Contacts Write-Back Operations (Story 9.3)
 *
 * Extracted from AppleContactsSyncService.ts for module decomposition.
 * Handles syncing PersonalFLOW changes back to Apple Contacts:
 * field-level diffing, queue processing, and permission error handling.
 */

import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { EntityService } from '../../../services/kg/EntityService.types';
import { MacContactsBridge } from '../native/MacContactsBridge';
import type { MacContactRecord } from '../native/MacContactsBridge';
import type { AppleSyncStateRepository } from '../repositories/AppleSyncStateRepository';
import type {
  WriteBackQueueRepository,
  WriteBackQueueStats,
} from '../repositories/WriteBackQueueRepository';
import type { ContactSourceRecordRepository } from '../../../repositories/ContactSourceRecordRepository';
import type { RawRecord } from '../../../services/kg/sync/SyncConnector.types';
import {
  APPLE_SOURCE_CONNECTOR,
  isAppleSourceRecordTombstoned,
} from '../sync/AppleLocalStore';
import { logger } from '../../../utils/logger';

/** KG snake_case field → Apple contact field mapping */
export const FIELD_MAP: Record<string, string> = {
  first_name: 'first_name',
  last_name: 'last_name',
  middle_name: 'middle_name',
  company: 'organization',
  job_title: 'job_title',
  department: 'department',
  bio: 'note',
};

/**
 * The engine's write-side port (Story 53.6, Task 3): the SAME
 * `AppleSyncConnector.upload`/`deleteRemote` the engine itself calls, which
 * tags every write `transactionAuthor: 'PersonalFLOW'` (echo suppression).
 * A narrow structural type — never a concrete `AppleSyncConnector` import
 * here — so unit tests inject a plain fake.
 */
export interface AppleSyncUploadPort {
  upload(
    ident: string,
    payload: RawRecord
  ): Promise<{ remoteRef: string; remoteVersion: string }>;
  deleteRemote(ident: string): Promise<void>;
}

/**
 * Narrow read port over `SyncConflictRepository.getOpen` (Story 53.2). The
 * write-back path re-consults the engine's OPEN `sync_conflicts` for a
 * contact's resolved ident before overwriting the live Apple record, so a
 * contact the engine already flagged as conflicted is never silently
 * clobbered. A structural type — the concrete `SyncConflictRepository`
 * satisfies it — so unit tests inject a plain fake.
 */
export interface OpenConflictLookupPort {
  getOpen(source: string, ident: string): { status: string } | undefined;
}

/** Dependencies required by write-back operations */
export interface WriteBackDeps {
  entityService: EntityService;
  syncStateRepo: AppleSyncStateRepository;
  /** Re-consults the engine's OPEN `sync_conflicts` (Story 53.2) for the
   * resolved Apple ident before writing: an open conflict SKIPS the write
   * instead of clobbering the Apple side the engine already flagged. */
  conflictRepo: OpenConflictLookupPort;
  /** 52.1 raw layer — resolves the live per-container Apple ident for a
   * contact synced via the engine (Story 53.6 AC3); falls back to
   * `syncStateRepo`'s legacy `apple_identifier` when absent. */
  sourceRecordRepo: ContactSourceRecordRepository;
  writeBackRepo: WriteBackQueueRepository;
  /** The engine's upload/delete port. Null when the engine composition
   * hasn't been wired yet (e.g. non-macOS) — write-back then falls back to
   * writing directly through `MacContactsBridge`, same as pre-cutover. */
  connector: AppleSyncUploadPort | null;
  /** Main-process consent re-check (`macContacts.writeBackEnabled`) enforced
   * in the service itself, not only the IPC handler. A false result refuses
   * the write before any native macOS access. */
  isWriteBackEnabled: () => Promise<boolean>;
  isMacOS: () => boolean;
}

/** Resolve the ident to write back to: prefer the engine's live
 * per-container record (Story 53.6 AC3) so a contact synced only through
 * the engine (never had an `apple_sync_state` row) is still reachable;
 * fall back to the legacy unified `apple_identifier` when no source record
 * exists yet (pre-cutover contact whose first engine resync hasn't run). */
function resolveWriteBackIdent(
  deps: Pick<WriteBackDeps, 'sourceRecordRepo'>,
  contactId: string,
  legacyAppleIdentifier: string | undefined
): string | undefined {
  const sourceRecord = deps.sourceRecordRepo
    .getByEntity(contactId)
    .find((r) => r.connector === 'apple' && !isAppleSourceRecordTombstoned(r));
  return sourceRecord?.remoteId ?? legacyAppleIdentifier;
}

/** Check if an error indicates Apple Contacts permission was revoked */
export function isPermissionRevokedError(error: { message?: string }): boolean {
  const msg = error?.message || '';
  return (
    msg.includes('-1743') ||
    msg.includes('errAEEventNotPermitted') ||
    msg.includes('not authorized')
  );
}

/** Compute field-level diff between KG entity props and Apple contact */
export function computeFieldDiff(
  kgProps: Record<string, unknown>,
  appleContact: MacContactRecord
): { changedFields: Partial<MacContactRecord>; syncedFieldNames: string[] } {
  const changedFields: Partial<MacContactRecord> = {};
  const syncedFieldNames: string[] = [];

  for (const [kgField, appleField] of Object.entries(FIELD_MAP)) {
    const kgValue = kgProps[kgField] || '';
    const appleValue =
      (appleContact as unknown as Record<string, unknown>)[appleField] || '';
    if (kgValue !== appleValue) {
      (changedFields as Record<string, unknown>)[appleField] = kgValue;
      syncedFieldNames.push(kgField);
    }
  }

  return { changedFields, syncedFieldNames };
}

/** Core sync logic for a single contact write-back */
async function executeSyncToApple(
  deps: Pick<
    WriteBackDeps,
    | 'entityService'
    | 'syncStateRepo'
    | 'sourceRecordRepo'
    | 'connector'
    | 'conflictRepo'
  >,
  contactId: string
): Promise<ServiceResult<{ synced_fields: string[] }>> {
  const entityResult = await deps.entityService.getEntity(contactId);
  if (!entityResult?.success || !entityResult.data) {
    return { success: false, error: `Contact not found: ${contactId}` };
  }
  const props = entityResult.data.properties || {};

  // Story 53.6 AC3: a contact synced only through the engine never gets an
  // `apple_sync_state` row — `syncState` is now advisory (legacy fallback +
  // bookkeeping), never required for the ident lookup itself.
  const syncState = await deps.syncStateRepo.findByContactId(contactId);
  const ident = resolveWriteBackIdent(
    deps,
    contactId,
    syncState?.apple_identifier
  );
  if (!ident) {
    return {
      success: false,
      error: `No Apple sync record found for contact ${contactId}`,
    };
  }

  // Gap 1 (Story 53.2 re-consult): the sync engine must re-check open
  // conflicts before acting. If the engine already flagged this ident with an
  // OPEN `sync_conflicts` row (the Apple side changed since our last synced
  // base), SKIP the write entirely — the bridge is never touched — so the
  // conflict resolution flow, not this blind field-diff, decides the outcome.
  const openConflict = deps.conflictRepo.getOpen(APPLE_SOURCE_CONNECTOR, ident);
  if (openConflict) {
    logger.warn('Write-back skipped: open sync conflict for contact', {
      contactId,
      ident,
    });
    return {
      success: false,
      error: `Open sync conflict for contact ${contactId}; write-back skipped until resolved`,
    };
  }

  const bridge = MacContactsBridge.getInstance();
  const appleContact = await bridge.getById(ident);
  if (!appleContact) {
    return {
      success: false,
      error: `Apple contact not found: ${ident}`,
    };
  }

  const { changedFields, syncedFieldNames } = computeFieldDiff(
    props as Record<string, unknown>,
    appleContact
  );

  if (syncedFieldNames.length === 0) {
    return { success: true, data: { synced_fields: [] } };
  }

  // Story 53.6 AC3: drain through the engine's upload path when wired (sets
  // transactionAuthor: 'PersonalFLOW' for echo suppression) — falls back to
  // the direct bridge write only when the engine composition isn't live yet
  // (e.g. non-macOS test doubles).
  if (deps.connector) {
    await deps.connector.upload(ident, {
      ident,
      ...changedFields,
    } as RawRecord);
  } else {
    const result = await bridge.update(ident, changedFields);
    if (!result) {
      return { success: false, error: 'Failed to update Apple contact' };
    }
  }

  if (!syncState) {
    logger.info('Contact synced to Apple Contacts (no legacy sync state)', {
      contactId,
      syncedFields: syncedFieldNames,
    });
    return { success: true, data: { synced_fields: syncedFieldNames } };
  }

  await deps.syncStateRepo.save({
    ...syncState,
    sync_direction: 'to_apple',
    sync_status: 'synced',
    last_synced: new Date(),
  });

  logger.info('Contact synced to Apple Contacts', {
    contactId,
    syncedFields: syncedFieldNames,
  });

  return { success: true, data: { synced_fields: syncedFieldNames } };
}

/**
 * Sync a single contact's changes back to Apple Contacts.
 * Performs field-level diff and writes only changed fields.
 *
 * Gap 2 (consent gate): the `macContacts.writeBackEnabled` eligibility gate is
 * re-checked here, first thing, in the main-process service — not only in the
 * IPC handler — so any caller that reaches this function (a cron job, a
 * different IPC channel, a test harness) cannot perform a live macOS write
 * without consent.
 */
export async function syncContactToApple(
  deps: Pick<
    WriteBackDeps,
    | 'entityService'
    | 'syncStateRepo'
    | 'sourceRecordRepo'
    | 'connector'
    | 'conflictRepo'
    | 'isWriteBackEnabled'
    | 'isMacOS'
  >,
  contactId: string
): Promise<ServiceResult<{ synced_fields: string[] }>> {
  if (!(await deps.isWriteBackEnabled())) {
    return { success: false, error: 'Write-back is not enabled' };
  }

  return (await attemptSyncToApple(deps, contactId)).result;
}

/** One write-back attempt plus a classification flag the batch loop uses to
 * abort the remainder of a queue when Apple Contacts permission was revoked. */
interface WriteBackAttempt {
  result: ServiceResult<{ synced_fields: string[] }>;
  /** True only when the underlying native/connector write failed with a
   * permission-revoked error — the signal that revocation happened mid-batch
   * and every remaining entry would fail the same way. */
  permissionRevoked: boolean;
}

/**
 * Core single-contact write-back. Runs the macOS guard and the write, and
 * CLASSIFIES a permission-revoked failure (Gap 3) so callers can distinguish
 * it from an ordinary business failure. Never throws — a revoked-permission
 * error is caught here and surfaced as `{ permissionRevoked: true }` rather
 * than rethrown, keeping the public `syncContactToApple` contract (a
 * `ServiceResult`, never an exception) intact while still letting the batch
 * loop react to it.
 */
async function attemptSyncToApple(
  deps: Pick<
    WriteBackDeps,
    | 'entityService'
    | 'syncStateRepo'
    | 'sourceRecordRepo'
    | 'connector'
    | 'conflictRepo'
    | 'isMacOS'
  >,
  contactId: string
): Promise<WriteBackAttempt> {
  if (!deps.isMacOS()) {
    return {
      result: { success: false, error: 'Not running on macOS' },
      permissionRevoked: false,
    };
  }

  try {
    return {
      result: await executeSyncToApple(deps, contactId),
      permissionRevoked: false,
    };
  } catch (error: any) {
    if (isPermissionRevokedError(error)) {
      logger.error('Apple Contacts permission revoked', { contactId });
      return {
        result: {
          success: false,
          error:
            'Permission revoked. Please re-authorize Apple Contacts access.',
        },
        permissionRevoked: true,
      };
    }

    logger.error('Failed to sync contact to Apple', {
      contactId,
      error: error?.message || String(error),
    });
    return {
      result: { success: false, error: error?.message || 'Unknown error' },
      permissionRevoked: false,
    };
  }
}

/** Mark all remaining queue entries as failed due to permission revocation */
async function failRemainingEntries(
  writeBackRepo: WriteBackQueueRepository,
  entries: Array<{ id: string; contact_id: string }>,
  startIndex: number
): Promise<number> {
  let count = 0;
  for (let i = startIndex; i < entries.length; i++) {
    await writeBackRepo.markFailed(entries[i].id, 'Permission revoked');
    count++;
  }
  return count;
}

/** Process individual queue entries, halting on permission revocation.
 *
 * Gap 3: the batch consults each attempt's `permissionRevoked` classification
 * (not a thrown error, which `attemptSyncToApple` never re-raises) so a
 * revocation detected at entry N bulk-fails entries N+1… via
 * `failRemainingEntries` instead of pointlessly re-attempting each against a
 * bridge that will keep rejecting. */
async function processQueueEntries(
  deps: Pick<
    WriteBackDeps,
    | 'entityService'
    | 'syncStateRepo'
    | 'sourceRecordRepo'
    | 'connector'
    | 'conflictRepo'
    | 'writeBackRepo'
    | 'isMacOS'
  >,
  entries: Array<{ id: string; contact_id: string }>
): Promise<{ succeeded: number; failed: number }> {
  let succeeded = 0;
  let failed = 0;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const { result, permissionRevoked } = await attemptSyncToApple(
      deps,
      entry.contact_id
    );

    if (result.success) {
      await deps.writeBackRepo.markCompleted(entry.id);
      succeeded++;
    } else {
      await deps.writeBackRepo.markFailed(
        entry.id,
        result.error || 'Unknown error'
      );
      failed++;
    }

    if (permissionRevoked) {
      failed += await failRemainingEntries(deps.writeBackRepo, entries, i + 1);
      break;
    }
  }

  return { succeeded, failed };
}

/**
 * Process the write-back queue: dequeue entries and sync each to Apple.
 */
export async function processWriteBackQueue(
  deps: WriteBackDeps,
  options?: { batch_size?: number }
): Promise<
  ServiceResult<{ processed: number; succeeded: number; failed: number }>
> {
  // Gap 2 (consent gate): enforce `macContacts.writeBackEnabled` in the
  // main-process service, first thing, before dequeuing or touching macOS.
  if (!(await deps.isWriteBackEnabled())) {
    return { success: false, error: 'Write-back is not enabled' };
  }

  const batchSize = options?.batch_size || 10;

  try {
    const entries = await deps.writeBackRepo.dequeue(batchSize);
    if (entries.length === 0) {
      return {
        success: true,
        data: { processed: 0, succeeded: 0, failed: 0 },
      };
    }

    const { succeeded, failed } = await processQueueEntries(deps, entries);

    return {
      success: true,
      data: { processed: entries.length, succeeded, failed },
    };
  } catch (error: any) {
    logger.error('Failed to process write-back queue', {
      error: error?.message || String(error),
    });
    return { success: false, error: error?.message || 'Unknown error' };
  }
}

/**
 * Get write-back queue statistics.
 */
export async function getWriteBackQueueStats(
  writeBackRepo: WriteBackQueueRepository
): Promise<ServiceResult<WriteBackQueueStats>> {
  try {
    const stats = await writeBackRepo.getQueueStats();
    return { success: true, data: stats };
  } catch (error: any) {
    return { success: false, error: error?.message || 'Unknown error' };
  }
}
