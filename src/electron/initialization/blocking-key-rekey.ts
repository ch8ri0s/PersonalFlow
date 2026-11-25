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
 * - the seal (`dedup.blockingKeyRekey.v1`) is written LAST, only after every
 *   contact was re-keyed, so a partial failure retries on the next launch;
 * - consecutive failures are counted and the condition is logged with a
 *   greppable marker at the threshold;
 * - idempotent: a re-run recomputes the same keys.
 *
 * Never blocks the main thread: contacts are re-keyed in chunks of
 * {@link REKEY_CHUNK_SIZE}, yielding to the event loop before each chunk.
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

/** Settings key: `true` once every current contact was re-keyed. */
export const BLOCKING_KEY_REKEY_SEAL_KEY = 'dedup.blockingKeyRekey.v1';

/** Settings key: consecutive failed runs, reset to 0 on success. */
export const BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY =
  'dedup.blockingKeyRekey.failureCount';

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
    Pick<BlockingKeyService, 'listCurrentContactIds'>;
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
}

/**
 * Run the re-key. NEVER rejects: a throw would surface as an unhandled
 * rejection out of the startup path.
 */
export async function runBlockingKeyRekey(
  deps: BlockingKeyRekeyDependencies,
  chunkSize: number = REKEY_CHUNK_SIZE
): Promise<BlockingKeyRekeyOutcome> {
  let contacts = 0;
  let rekeyed = 0;
  try {
    if (await isSealed(deps)) {
      return { status: 'already_sealed', contacts, rekeyed };
    }

    let afterId = '';
    for (;;) {
      await yieldToEventLoop();
      const ids = deps.blockingKeyService.listCurrentContactIds(
        afterId,
        chunkSize
      );
      if (ids.length === 0) break;
      rekeyed += rekeyContacts(deps.blockingKeyService, ids, OPERATION);
      contacts += ids.length;
      afterId = ids.at(-1)!;
    }

    if (rekeyed < contacts) {
      throw new Error(
        `${contacts - rekeyed} of ${contacts} contacts could not be re-keyed`
      );
    }

    // Seal LAST: a failed reset or seal write leaves the store unsealed and
    // the job retries on the next launch.
    await writeSetting(deps, BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY, 0);
    await writeSetting(deps, BLOCKING_KEY_REKEY_SEAL_KEY, true);
    logger.info('Blocking-key re-key complete (sealed)', {
      contacts,
      rekeyed,
    });
    return { status: 'sealed', contacts, rekeyed };
  } catch (error) {
    await handleFailure(deps, error);
    return { status: 'failed', contacts, rekeyed };
  }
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
