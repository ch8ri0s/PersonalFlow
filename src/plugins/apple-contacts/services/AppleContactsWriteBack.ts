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
import {
  computeContactMethodsDiff,
  fetchHydratedContactMethods,
  type ContactHydrationPort,
} from './appleContactMethodsDiff';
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
import {
  PRIVACY_CONSENT_UNAVAILABLE_ERROR,
  type ConsentDecision,
} from './appleConsentGate';
import { CONSENT_REQUIRED_CODE } from '../../../services/kg/privacy/consentInterlock';
import { isRemoteWriteRefusedError } from '../../../services/kg/sync/remoteWriteRefused';

/** KG snake_case field → Apple contact field mapping (scalar 1:1 fields
 * only -- emails/phones/addresses are multi-valued and diffed separately by
 * `computeContactMethodsDiff`, Story 53.7 AC2). */
export const FIELD_MAP: Record<string, string> = {
  first_name: 'first_name',
  last_name: 'last_name',
  middle_name: 'middle_name',
  company: 'organization',
  job_title: 'job_title',
  department: 'department',
  bio: 'note',
};

export {
  computeContactMethodsDiff,
  mapKgTypeToAppleLabel,
  normalizeEmailKey,
  normalizePhoneKey,
  type AppleLabeledValue,
  type ContactHydrationPort,
} from './appleContactMethodsDiff';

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

/** Rejection message for `CONSENT_REQUIRED`. That code covers BOTH a grant
 * that was never given (a sealed store with no record) and an explicit
 * withdrawal, so the wording claims neither alone — it pairs with
 * `PRIVACY_CONSENT_UNAVAILABLE_ERROR` and shares the "missing or has been
 * withdrawn" wording of the Gmail and plugin activation refusals (DW-167).
 * Every main-process Apple-touching operation rejects with this clean
 * ServiceResult error — never a throw that would crash sync scheduling. */
export const PRIVACY_CONSENT_REQUIRED_ERROR =
  'Privacy consent for mac_contacts is missing or has been withdrawn';

/**
 * Turn a refusing {@link ConsentDecision} into the `ServiceResult` every gated
 * entrypoint returns (Story 62.4 AC3). The refusal `code` IS the decision; the
 * two codes carry DIFFERENT messages on purpose: an unreadable consent store
 * must never be reported to the user as a decision they made (FR25). Shared by
 * the write-back path and by `AppleContactsSyncService`'s import/sync
 * entrypoints so the refusal identity has exactly one definition.
 */
export function consentRefusal(decision: Exclude<ConsentDecision, 'allow'>): {
  success: false;
  error: string;
  code: string;
} {
  const error =
    decision === CONSENT_REQUIRED_CODE
      ? PRIVACY_CONSENT_REQUIRED_ERROR
      : PRIVACY_CONSENT_UNAVAILABLE_ERROR;
  return { success: false, error, code: decision };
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
  /** Story 62.4: the `mac_contacts` consent gate, consulted at CALL time
   * (never cached at construction). Anything other than `'allow'` — a missing
   * grant on a SEALED store, an explicit revocation, or an unreadable consent
   * or seal — rejects a queue drain or single write before any dequeue or
   * native access, leaving the queue intact so re-granting consent resumes
   * cleanly. DW-169: a drain also re-consults it before every entry after the
   * first; a mid-drain refusal fails the rest of that batch. Settings' "retry
   * failed" re-pends them only while under its retry cap — each halt counts
   * as a retry, as with a permission revocation. {@link consentRefusal} maps
   * the verdict to its refusal. */
  checkMacContactsConsent: () => Promise<ConsentDecision>;
  isMacOS: () => boolean;
  /** Story 53.7 AC2: optional hydration port supplying a contact's
   * `has_email`/`has_phone` KG relations so write-back can diff and push
   * them to Apple as CN labeled arrays. `null`/`undefined` -- the
   * composition root hasn't wired it yet -- skips email/phone diffing
   * entirely (same backward-compatible default as `connector` above). */
  contactHydration?: ContactHydrationPort | null;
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
    | 'contactHydration'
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

  // Story 53.7 AC2: emails/phones, diffed separately from the scalar
  // FIELD_MAP (they're multi-valued). `hydratedMethods` is `null` when the
  // port isn't wired, in which case this is a pure no-op -- `changedFields`
  // simply never gains `emails`/`phones` keys, so Swift never touches them.
  const hydratedMethods = await fetchHydratedContactMethods(
    deps,
    entityResult.data
  );
  const methodsDiff = computeContactMethodsDiff(appleContact, hydratedMethods);
  Object.assign(changedFields, methodsDiff.changedFields);
  syncedFieldNames.push(...methodsDiff.syncedFieldNames);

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
    | 'checkMacContactsConsent'
    | 'isMacOS'
    | 'contactHydration'
  >,
  contactId: string
): Promise<ServiceResult<{ synced_fields: string[] }>> {
  // AC6 row 4: `writeBackEnabled` is evaluated FIRST, so a disabled toggle
  // refuses with its own error and no consent code even when consent would
  // also refuse. Keep this ordering — the four-row table pins it.
  if (!(await deps.isWriteBackEnabled())) {
    return { success: false, error: 'Write-back is not enabled' };
  }
  // Story 62.4: a refusing mac_contacts consent rejects the write regardless
  // of the (possibly stale) writeBackEnabled toggle — before any native access.
  const decision = await deps.checkMacContactsConsent();
  if (decision !== 'allow') {
    return consentRefusal(decision);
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
  /** True when the gated write port refused the write (write-back switched
   * off or consent withdrawn after the drain's own check): not allowed right
   * now, so the batch requeues instead of failing. */
  writeRefused?: boolean;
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
    | 'contactHydration'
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
    if (isRemoteWriteRefusedError(error)) {
      logger.info('Apple write refused by the write gate; deferring', {
        contactId,
      });
      return {
        result: { success: false, error: error.message },
        permissionRevoked: false,
        writeRefused: true,
      };
    }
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

/** Why a drain stopped early. `fail` (Apple permission revoked) marks the
 * rest failed; `requeue` (write-back off, or privacy consent refused) puts the
 * rest back to pending without counting a retry, so they replay once writes
 * are allowed again (D2: deferral means "queued until allowed"). */
interface DrainHalt {
  startIndex: number;
  kind: 'fail' | 'requeue';
  reason: string;
}

/** Mark the queue rows of entries from `halt.startIndex` on as failed with
 * `halt.reason`, without reading or writing their contacts in the KG or Apple
 * — an Apple permission revocation. Returns how many rows were marked. */
async function failRemainingEntries(
  writeBackRepo: WriteBackQueueRepository,
  entries: Array<{ id: string; contact_id: string }>,
  halt: DrainHalt
): Promise<number> {
  // Each markFailed is one synchronous UPDATE with no transaction, so the
  // rows are independent: settle them all, so one failing neither leaves
  // later rows unmarked nor loses the count of the ones that were marked.
  const remaining = entries.slice(halt.startIndex);
  const results = await Promise.allSettled(
    remaining.map((entry) => writeBackRepo.markFailed(entry.id, halt.reason))
  );
  const unmarked = remaining.filter(
    (_entry, index) => results[index].status === 'rejected'
  );
  if (unmarked.length > 0) {
    logger.error('Failed to mark write-back entries failed after a halt', {
      entryIds: unmarked.map((entry) => entry.id),
    });
  }
  return remaining.length - unmarked.length;
}

/** Put the entries from `halt.startIndex` on back to pending, retry count
 * unchanged — writes are refused right now, not failing. Returns how many
 * rows were requeued; a failed requeue is logged, never thrown. */
async function requeueRemainingEntries(
  writeBackRepo: WriteBackQueueRepository,
  entries: Array<{ id: string; contact_id: string }>,
  halt: DrainHalt
): Promise<{ deferred: number; failed: number }> {
  const ids = entries.slice(halt.startIndex).map((entry) => entry.id);
  try {
    const requeued = await writeBackRepo.requeue(ids);
    logger.info('Write-back drain halted; remaining entries requeued', {
      reason: halt.reason,
      requeued,
    });
    return { deferred: requeued, failed: 0 };
  } catch (error) {
    // `dequeue` reads only `pending`, so a row left `processing` would never
    // be picked up again: mark it failed instead, which "Retry failed" can
    // recover.
    logger.error('Failed to requeue write-back entries; marking them failed', {
      entryIds: ids,
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      deferred: 0,
      failed: await failRemainingEntries(writeBackRepo, entries, halt),
    };
  }
}

/** Re-read both write gates for a later entry of a drain. Returns the refusal
 * reason, or null when writing is allowed. Fails closed on a throw. */
async function midDrainWriteRefusal(
  deps: Pick<WriteBackDeps, 'isWriteBackEnabled' | 'checkMacContactsConsent'>
): Promise<string | null> {
  try {
    if (!(await deps.isWriteBackEnabled())) return 'Write-back is not enabled';
    const decision = await deps.checkMacContactsConsent();
    return decision === 'allow' ? null : consentRefusal(decision).error;
  } catch (error) {
    logger.warn('Write-back gate unreadable mid-drain; deferring the rest', {
      error: error instanceof Error ? error.message : String(error),
    });
    return 'Write-back eligibility could not be verified';
  }
}

/** Process individual queue entries, halting on permission revocation or a
 * mid-drain write refusal.
 *
 * Gap 3: the batch consults each attempt's `permissionRevoked` classification
 * (not a thrown error, which `attemptSyncToApple` never re-raises) so a
 * revocation detected at entry N bulk-fails entries N+1… via
 * `failRemainingEntries` instead of pointlessly re-attempting each against a
 * bridge that will keep rejecting.
 *
 * DW-169 / PR #966: the write-back toggle AND privacy consent are
 * re-consulted before every entry after the first (entry 0 is covered by
 * `processWriteBackQueue`'s pre-dequeue gates). A refusal mid-drain — or the
 * gated port refusing the current entry because a gate flipped after that
 * check — requeues the current entry and every later one, retry count
 * unchanged and their contacts untouched, exactly like the pre-dequeue gate
 * that leaves entries pending. A refusal never burns a retry. No re-check runs
 * after a halt. */
async function processQueueEntries(
  deps: Pick<
    WriteBackDeps,
    | 'entityService'
    | 'syncStateRepo'
    | 'sourceRecordRepo'
    | 'connector'
    | 'conflictRepo'
    | 'writeBackRepo'
    | 'isWriteBackEnabled'
    | 'checkMacContactsConsent'
    | 'isMacOS'
    | 'contactHydration'
  >,
  entries: Array<{ id: string; contact_id: string }>
): Promise<{ succeeded: number; failed: number; deferred: number }> {
  let succeeded = 0;
  let failed = 0;
  let halt: DrainHalt | null = null;

  for (let i = 0; i < entries.length; i++) {
    const refusal = i > 0 ? await midDrainWriteRefusal(deps) : null;
    if (refusal) {
      halt = { startIndex: i, kind: 'requeue', reason: refusal };
      break;
    }
    const entry = entries[i];
    const { result, permissionRevoked, writeRefused } =
      await attemptSyncToApple(deps, entry.contact_id);

    if (writeRefused) {
      halt = {
        startIndex: i,
        kind: 'requeue',
        reason: result.error || 'Write refused',
      };
      break;
    }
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
      halt = { startIndex: i + 1, kind: 'fail', reason: 'Permission revoked' };
      break;
    }
  }

  let deferred = 0;
  if (halt?.kind === 'requeue') {
    const settled = await requeueRemainingEntries(
      deps.writeBackRepo,
      entries,
      halt
    );
    deferred = settled.deferred;
    failed += settled.failed;
  } else if (halt) {
    failed += await failRemainingEntries(deps.writeBackRepo, entries, halt);
  }
  return { succeeded, failed, deferred };
}

/**
 * Process the write-back queue: dequeue entries and sync each to Apple.
 */
export async function processWriteBackQueue(
  deps: WriteBackDeps,
  options?: { batch_size?: number }
): Promise<
  ServiceResult<{
    processed: number;
    succeeded: number;
    failed: number;
    /** Entries put back to pending because writes were refused (D2). */
    deferred: number;
  }>
> {
  // Gap 2 (consent gate): enforce `macContacts.writeBackEnabled` in the
  // main-process service, first thing, before dequeuing or touching macOS.
  // AC6 row 4 pins this ordering — a disabled toggle refuses with its own
  // error and no consent code even when consent would also refuse.
  if (!(await deps.isWriteBackEnabled())) {
    return { success: false, error: 'Write-back is not enabled' };
  }
  // Story 62.4: a refusing mac_contacts consent rejects the drain BEFORE any
  // dequeue — entries stay pending so re-granting consent resumes cleanly.
  // This covers entry 0; `processQueueEntries` re-checks before each later one.
  const decision = await deps.checkMacContactsConsent();
  if (decision !== 'allow') {
    return consentRefusal(decision);
  }

  const batchSize = options?.batch_size || 10;

  try {
    const entries = await deps.writeBackRepo.dequeue(batchSize);
    if (entries.length === 0) {
      return {
        success: true,
        data: { processed: 0, succeeded: 0, failed: 0, deferred: 0 },
      };
    }

    const { succeeded, failed, deferred } = await processQueueEntries(
      deps,
      entries
    );

    return {
      success: true,
      data: { processed: entries.length, succeeded, failed, deferred },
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
