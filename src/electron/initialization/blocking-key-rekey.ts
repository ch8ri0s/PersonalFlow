// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-299 — one-shot, sealed re-key of every contact's dedup blocking keys.
 *
 * Contacts keyed before DW-282 were keyed from an incoming payload, not from
 * what is stored, and nothing re-keys a contact that is never edited again.
 * DW-298/339/340 then changed the keying rule itself (Email/Phone entities
 * win, tombstoned source records are ignored, every email/phone becomes a
 * child key). This job recomputes every current contact's keys from its
 * stored state once, which also fills `contact_blocking_key_values`.
 *
 * Same shape as the consent backfill (`consent-backfill.ts`):
 * - fire-and-forget from `registerServiceHandlers`, never rejects;
 * - the seal (`dedup.blockingKeyRekey.v2`) is written LAST, only after every
 *   contact was re-keyed, so a partial failure retries on the next launch;
 *   DW-356 bumped it from v1 so every install re-keys once more: contacts
 *   keyed before DW-346 lack the source-record company/LinkedIn keys,
 *   and keys written from since-tombstoned records (DW-339) are stale. A
 *   v1 seal left by an earlier run is ignored, not deleted;
 * - consecutive failures are counted and the condition is logged with a
 *   greppable marker at the threshold;
 * - idempotent: a re-run recomputes the same keys.
 *
 * Never blocks the main thread: contacts are re-keyed in chunks of
 * {@link REKEY_CHUNK_SIZE}, yielding to the event loop before each chunk.
 * DW-345: each chunk is one batched read and one transaction
 * (`rekeyContacts`), retried contact by contact if that batch throws.
 */
import { setImmediate } from 'node:timers';
import { logger } from '../../utils/logger';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import {
  rekeyContacts,
  type BlockingKeyRekeyer,
} from '../../services/kg/workflows/deduplication/blocking/rekeyContacts';
import type { BlockingKeyService } from '../../services/kg/workflows/deduplication/blocking/BlockingKeyService';
import { REKEY_CHUNK_SIZE } from './contactDedupWiring';

/**
 * Settings key: `true` once every current contact was re-keyed. DW-356: v2
 * (the v1 seal, `dedup.blockingKeyRekey.v1`, no longer counts).
 */
export const BLOCKING_KEY_REKEY_SEAL_KEY = 'dedup.blockingKeyRekey.v2';

/**
 * Settings key: consecutive failed runs, reset to 0 on success. Versioned
 * with the seal (DW-356): failures an unsealed v1 run left behind
 * (`dedup.blockingKeyRekey.failureCount`) must not trip the threshold on the
 * first v2 run, so each version counts its own.
 */
export const BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY =
  'dedup.blockingKeyRekey.v2.failureCount';

/** Consecutive failures tolerated quietly before the marker is logged. */
export const BLOCKING_KEY_REKEY_FAILURE_THRESHOLD = 3;

/** Greppable marker for a repeatedly failing (or unrecordable) run. */
export const BLOCKING_KEY_REKEY_FAILURE_MARKER =
  'BLOCKING_KEY_REKEY_REPEATED_FAILURE';

const SETTINGS_CATEGORY = 'contacts';
const OPERATION = 'blockingKeyRekey';

/** The narrow slice of each service this job needs. */
export interface BlockingKeyRekeyDependencies {
  blockingKeyService: BlockingKeyRekeyer &
    Pick<
      BlockingKeyService,
      'listCurrentContactIds' | 'purgeNonCurrentContactKeys'
    >;
  settingsService: {
    getSetting: (key: string) => Promise<ServiceResult<unknown>>;
    setSetting: (options: {
      key: string;
      value: unknown;
      category?: string;
    }) => Promise<ServiceResult<unknown>>;
  };
}

type SettingsDependencies = Pick<
  BlockingKeyRekeyDependencies,
  'settingsService'
>;

/** Outcome of one run, for logging and tests. */
export interface BlockingKeyRekeyOutcome {
  status: 'sealed' | 'already_sealed' | 'failed';
  contacts: number;
  rekeyed: number;
  /** Key rows of no-longer-current contacts removed by this run. */
  purged: number;
}

/** Most still-failing ids logged when the job seals past them. */
const MAX_LOGGED_FAILED_IDS = 100;

/**
 * Run the re-key. NEVER rejects: a throw would surface as an unhandled
 * rejection out of the startup path.
 */
export async function runBlockingKeyRekey(
  deps: BlockingKeyRekeyDependencies,
  chunkSize: number = REKEY_CHUNK_SIZE
): Promise<BlockingKeyRekeyOutcome> {
  const pageSize =
    Number.isSafeInteger(chunkSize) && chunkSize > 0
      ? chunkSize
      : REKEY_CHUNK_SIZE;
  let contacts = 0;
  let rekeyed = 0;
  let purged = 0;
  const failedIds: string[] = [];
  try {
    if (await isSealed(deps)) {
      return { status: 'already_sealed', contacts, rekeyed, purged };
    }

    // Stale rows of merged-away / deleted contacts take fan-out cap slots.
    purged = deps.blockingKeyService.purgeNonCurrentContactKeys();

    let afterId = '';
    for (;;) {
      await yieldToEventLoop();
      const ids = deps.blockingKeyService.listCurrentContactIds(
        afterId,
        pageSize
      );
      if (ids.length === 0) break;
      rekeyed += rekeyContacts(
        deps.blockingKeyService,
        ids,
        OPERATION,
        failedIds
      );
      contacts += ids.length;
      afterId = ids.at(-1)!;
    }

    if (failedIds.length > 0) {
      await sealPastFailuresOrThrow(deps, failedIds, contacts);
    }

    // Seal LAST: a failed reset or seal write leaves the store unsealed and
    // the job retries on the next launch.
    await writeSetting(deps, BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY, 0);
    await writeSetting(deps, BLOCKING_KEY_REKEY_SEAL_KEY, true);
    logger.info('Blocking-key re-key complete (sealed)', {
      contacts,
      rekeyed,
      purged,
    });
    return { status: 'sealed', contacts, rekeyed, purged };
  } catch (error) {
    await handleFailure(deps, error);
    return { status: 'failed', contacts, rekeyed, purged };
  }
}

/**
 * Some contacts failed to re-key. Below the failure threshold the run fails
 * (no seal, retried next launch). Once this run would reach the threshold,
 * the job seals anyway — one contact that always throws must not re-key the
 * whole base on every launch — and logs the still-failing ids once.
 */
async function sealPastFailuresOrThrow(
  deps: SettingsDependencies,
  failedIds: readonly string[],
  contacts: number
): Promise<void> {
  const message = `${failedIds.length} of ${contacts} contacts could not be re-keyed`;
  const previousFailures = await readFailureCount(deps);
  if (
    previousFailures === null ||
    previousFailures + 1 < BLOCKING_KEY_REKEY_FAILURE_THRESHOLD
  ) {
    throw new Error(message);
  }
  logger.error(
    `${BLOCKING_KEY_REKEY_FAILURE_MARKER}: ${message} after ${previousFailures + 1} runs; sealing anyway`,
    {
      failed_ids: failedIds.slice(0, MAX_LOGGED_FAILED_IDS),
      failed_count: failedIds.length,
    }
  );
}

/** Fire-and-forget entry point for startup. */
export function scheduleBlockingKeyRekey(
  deps: BlockingKeyRekeyDependencies
): void {
  void runBlockingKeyRekey(deps).catch((error: unknown) => {
    logger.warn('Blocking-key re-key failed', {
      error: error instanceof Error ? error.message : String(error),
    });
  });
  logger.info('Blocking-key re-key scheduled');
}

/**
 * Record a startup that could not run the job because services were
 * missing: a failed run unless the store is already sealed, so the counter
 * moves. Without a settings service the marker is logged straight away.
 * Rejects only if logging itself throws.
 */
export async function reportBlockingKeyRekeyUnavailable(
  missingServices: readonly string[],
  settingsService?: BlockingKeyRekeyDependencies['settingsService'] | null
): Promise<void> {
  const message = `blocking-key re-key could not run: missing ${missingServices.join(', ')}`;
  if (settingsService) {
    const deps = { settingsService };
    if (await isSealed(deps).catch(() => false)) {
      logger.info(`Blocking-key re-key not needed: ${message}, already sealed`);
      return;
    }
    await handleFailure(deps, new Error(message));
    return;
  }
  logger.error(
    `${BLOCKING_KEY_REKEY_FAILURE_MARKER}: ${message}; its failure count cannot be recorded`,
    { missing_services: missingServices }
  );
}

function yieldToEventLoop(): Promise<void> {
  return new Promise<void>((resolve) => setImmediate(resolve));
}

/** Only an explicit `true` counts as sealed; anything else re-runs. */
async function isSealed(deps: SettingsDependencies): Promise<boolean> {
  const result = await deps.settingsService.getSetting(
    BLOCKING_KEY_REKEY_SEAL_KEY
  );
  return result?.success === true && result.data === true;
}

async function writeSetting(
  deps: SettingsDependencies,
  key: string,
  value: unknown
): Promise<void> {
  const result = await deps.settingsService.setSetting({
    key,
    value,
    category: SETTINGS_CATEGORY,
  });
  if (result?.success !== true) {
    throw new Error(
      `Failed to write ${key}: ${result?.error ?? 'unknown error'}`
    );
  }
}

/** `null` = unreadable (failed read, throw, or not a non-negative integer). */
async function readFailureCount(
  deps: SettingsDependencies
): Promise<number | null> {
  try {
    const result = await deps.settingsService.getSetting(
      BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY
    );
    if (result?.success !== true) return null;
    const data = result.data;
    if (data === null || data === undefined) return 0;
    return typeof data === 'number' && Number.isSafeInteger(data) && data >= 0
      ? data
      : null;
  } catch {
    return null;
  }
}

async function handleFailure(
  deps: SettingsDependencies,
  error: unknown
): Promise<void> {
  const message = error instanceof Error ? error.message : String(error);
  const previousFailures = await readFailureCount(deps);
  if (previousFailures === null) {
    logger.error(
      `${BLOCKING_KEY_REKEY_FAILURE_MARKER}: blocking-key re-key failed and its failure count is unreadable`,
      { error: message }
    );
    return;
  }
  const failures = previousFailures + 1;
  try {
    await writeSetting(deps, BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY, failures);
  } catch (writeError) {
    logger.warn('Blocking-key re-key could not persist its failure count', {
      error:
        writeError instanceof Error ? writeError.message : String(writeError),
    });
  }
  if (failures >= BLOCKING_KEY_REKEY_FAILURE_THRESHOLD) {
    logger.error(
      `${BLOCKING_KEY_REKEY_FAILURE_MARKER}: blocking-key re-key has failed ${failures} times in a row`,
      { error: message, consecutive_failures: failures }
    );
    return;
  }
  logger.warn('Blocking-key re-key failed; will retry on next startup', {
    error: message,
    consecutive_failures: failures,
  });
}
