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

/** Dependencies required by write-back operations */
export interface WriteBackDeps {
  entityService: EntityService;
  syncStateRepo: AppleSyncStateRepository;
  writeBackRepo: WriteBackQueueRepository;
  isMacOS: () => boolean;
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
  deps: Pick<WriteBackDeps, 'entityService' | 'syncStateRepo'>,
  contactId: string
): Promise<ServiceResult<{ synced_fields: string[] }>> {
  const entityResult = await deps.entityService.getEntity(contactId);
  if (!entityResult?.success || !entityResult.data) {
    return { success: false, error: `Contact not found: ${contactId}` };
  }
  const props = entityResult.data.properties || {};

  const syncState = await deps.syncStateRepo.findByContactId(contactId);
  if (!syncState) {
    return {
      success: false,
      error: `No sync state found for contact ${contactId}`,
    };
  }

  const bridge = MacContactsBridge.getInstance();
  const appleContact = await bridge.getById(syncState.apple_identifier);
  if (!appleContact) {
    return {
      success: false,
      error: `Apple contact not found: ${syncState.apple_identifier}`,
    };
  }

  const { changedFields, syncedFieldNames } = computeFieldDiff(
    props as Record<string, unknown>,
    appleContact
  );

  if (syncedFieldNames.length === 0) {
    return { success: true, data: { synced_fields: [] } };
  }

  const result = await bridge.update(syncState.apple_identifier, changedFields);
  if (!result) {
    return { success: false, error: 'Failed to update Apple contact' };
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
 */
export async function syncContactToApple(
  deps: Pick<WriteBackDeps, 'entityService' | 'syncStateRepo' | 'isMacOS'>,
  contactId: string
): Promise<ServiceResult<{ synced_fields: string[] }>> {
  if (!deps.isMacOS()) {
    return { success: false, error: 'Not running on macOS' };
  }

  try {
    return await executeSyncToApple(deps, contactId);
  } catch (error: any) {
    if (isPermissionRevokedError(error)) {
      logger.error('Apple Contacts permission revoked', { contactId });
      return {
        success: false,
        error: 'Permission revoked. Please re-authorize Apple Contacts access.',
      };
    }

    logger.error('Failed to sync contact to Apple', {
      contactId,
      error: error?.message || String(error),
    });
    return { success: false, error: error?.message || 'Unknown error' };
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

/** Process individual queue entries, halting on permission revocation */
async function processQueueEntries(
  deps: Pick<
    WriteBackDeps,
    'entityService' | 'syncStateRepo' | 'writeBackRepo' | 'isMacOS'
  >,
  entries: Array<{ id: string; contact_id: string }>
): Promise<{ succeeded: number; failed: number }> {
  let succeeded = 0;
  let failed = 0;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    try {
      const result = await syncContactToApple(deps, entry.contact_id);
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
    } catch (error: any) {
      await deps.writeBackRepo.markFailed(
        entry.id,
        error?.message || 'Unknown error'
      );
      failed++;

      if (isPermissionRevokedError(error)) {
        failed += await failRemainingEntries(
          deps.writeBackRepo,
          entries,
          i + 1
        );
        break;
      }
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
