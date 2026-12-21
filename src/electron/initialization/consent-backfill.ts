// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 62.1 — one-shot, sealed consent backfill.
 *
 * Users who connected Gmail or Mac Contacts BEFORE consent-on-activation
 * existed have a working integration and no Consent record. Stories 62.3/62.4
 * make the gates strict; without this backfill every one of those users is
 * refused at the next launch.
 *
 * Three properties make writing consent on the user's behalf defensible:
 *
 * - **Honest provenance.** Every record this module writes carries
 *   `source: 'grandfathered'`, and its audit entry carries action
 *   `grandfather`. The app never claims the user clicked Allow.
 * - **Never overwrites.** `ConsentService.grantConsent` refuses to downgrade
 *   an existing record to `grandfathered`, so a genuine user grant survives
 *   untouched and a re-run writes nothing (idempotency comes from there, not
 *   from a pre-check here).
 * - **Silent until activated.** A user without real activation evidence (a
 *   connected Gmail Integration entity, or a recorded Mac Contacts import) is
 *   grandfathered into NOTHING. Given that a stray Consent row used to open
 *   the LinkedIn extension's capture gate, minting records speculatively is a
 *   privacy defect, not a convenience. The Mac Contacts write-back toggle is
 *   NOT evidence (DW-164, epic FR32b): it has no disclosure, audit entry or
 *   Consent entity of its own, so a toggle-only user gets no record and the
 *   sealed gate sends them through the activation disclosure on next use.
 *
 * The seal (`privacy.consentBackfill.v1`) is written only after every write
 * succeeded, so a partial failure retries on the next startup rather than
 * being silently abandoned.
 */
import { logger } from '../../utils/logger';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type {
  IntegrationConsent,
  IntegrationType,
} from '../../services/kg/privacy/ConsentService';
import {
  CONSENT_BACKFILL_SEAL_KEY,
  CONSENT_BACKFILL_FAILURE_COUNT_KEY,
  CONSENT_BACKFILL_FAILURE_THRESHOLD,
  decodeConsentBackfillFailureCount,
  decodeConsentSeal,
} from '../../services/kg/privacy/consentInterlock';
import { isHiddenSource } from '../../shared/hiddenSources';

/**
 * Settings key: set to `true` once the backfill has completed in full.
 *
 * Story 62.3 moved the declaration into `consentInterlock.ts` so the Gmail and
 * Apple gates can read the seal without a core module importing
 * `src/electron/**`. Re-exported here for the existing importers.
 */
export { CONSENT_BACKFILL_SEAL_KEY };

/** Settings key: consecutive failed runs, reset to 0 on success. */
export { CONSENT_BACKFILL_FAILURE_COUNT_KEY };

/**
 * Greppable marker logged once the failure count reaches the threshold, and
 * also whenever a failed or skipped run cannot be recorded (unreadable
 * counter, or no settings service at startup).
 */
export const CONSENT_BACKFILL_FAILURE_MARKER =
  'CONSENT_BACKFILL_REPEATED_FAILURE';

/** Consecutive failures tolerated quietly before the condition is surfaced. */
export { CONSENT_BACKFILL_FAILURE_THRESHOLD };

const MAC_LAST_IMPORT_SETTING = 'macContacts.lastImportAt';
/** The `toISOString()` shape: `YYYY-MM-DDTHH:mm:ss(.sss)Z`. */
const ISO_UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

/** The narrow slice of each service this module needs. */
export interface ConsentBackfillDependencies {
  entityService: {
    queryEntities: (filter: {
      type: string;
      properties?: Record<string, unknown>;
    }) => Promise<ServiceResult<{ entities: unknown[] }>>;
  };
  settingsService: {
    getSetting: (key: string) => Promise<ServiceResult<unknown>>;
    setSetting: (options: {
      key: string;
      value: unknown;
      category?: string;
    }) => Promise<ServiceResult<unknown>>;
  };
  consentService: {
    grantConsent: (
      integrationType: IntegrationType,
      scopes?: string[],
      source?: 'user_granted' | 'grandfathered'
    ) => Promise<ServiceResult<IntegrationConsent>>;
  };
}

/** All the seal read and failure-counter path need: no KG or consent state. */
type FailureCounterDependencies = Pick<
  ConsentBackfillDependencies,
  'settingsService'
>;

/**
 * Run the backfill. NEVER rejects: a throw would propagate through
 * `registerServiceHandlers` and abort the service bootstrap.
 */
export async function runConsentBackfill(
  deps: ConsentBackfillDependencies
): Promise<void> {
  try {
    if (await isSealed(deps)) {
      return;
    }

    await grandfatherGmail(deps);
    await grandfatherMacContacts(deps);

    // Reset is part of successful completion, not best effort. Seal LAST so
    // any failed grant OR reset leaves it unset and retries next startup.
    await writeSetting(deps, CONSENT_BACKFILL_FAILURE_COUNT_KEY, 0);
    await writeSetting(deps, CONSENT_BACKFILL_SEAL_KEY, true);
    logger.info('Consent backfill complete (sealed)');
  } catch (error) {
    await handleFailure(deps, error);
  }
}

/**
 * Fire-and-forget entry point for startup. Mirrors the embedding backfill's
 * scheduling shape (`intelligence-services.ts`): the app must not wait on it,
 * and a failure must not surface as an unhandled rejection.
 */
export function scheduleConsentBackfill(
  deps: ConsentBackfillDependencies
): void {
  void runConsentBackfill(deps).catch((error) => {
    logger.warn('Consent backfill failed', {
      error: error instanceof Error ? error.message : String(error),
    });
  });
  logger.info('Consent backfill scheduled');
}

/**
 * Record a startup that could not run the backfill because services were
 * missing (Epic 62 retro item 22). A skipped run is a failed run for FR29:
 * returning quietly would leave the persisted counter untouched, and
 * Diagnostics would never learn the backfill cannot run.
 *
 * With a settings service the seal is read first: a sealed store needs no
 * backfill, and nothing resets the counter on that path, so counting the skip
 * would build a permanent false "failed 3 times in a row". Otherwise (a failed
 * or thrown seal read counts as not sealed, as in `isSealed`) the skip goes
 * through the same `handleFailure` as a failed run (counter +1, marker at the
 * threshold, marker without a write when the counter is unreadable). Without a
 * settings service the counter cannot be written, so the marker is logged
 * straight away.
 *
 * Rejects only if logging itself throws; `startConsentBackfill` catches that.
 */
export async function reportConsentBackfillUnavailable(
  missingServices: readonly string[],
  settingsService?: ConsentBackfillDependencies['settingsService'] | null
): Promise<void> {
  const message = `consent backfill could not run: missing ${missingServices.join(', ')}`;
  if (settingsService) {
    const deps = { settingsService };
    if (await isSealed(deps).catch(() => false)) {
      logger.info(
        `Consent backfill not needed: ${message}, but the store is already sealed`
      );
      return;
    }
    await handleFailure(deps, new Error(message));
    return;
  }
  logger.error(
    `${CONSENT_BACKFILL_FAILURE_MARKER}: ${message}; its failure count cannot be recorded`,
    { missing_services: missingServices }
  );
}

/**
 * Decoded by the same `decodeConsentSeal` every gate uses. Only `sealed`
 * skips the run: an unreadable or malformed seal means "not sealed" here,
 * and the run is idempotent anyway.
 */
async function isSealed(deps: FailureCounterDependencies): Promise<boolean> {
  const result = await deps.settingsService.getSetting(
    CONSENT_BACKFILL_SEAL_KEY
  );
  return decodeConsentSeal(result) === 'sealed';
}

async function grandfatherGmail(
  deps: ConsentBackfillDependencies
): Promise<void> {
  // AD-31 (Story 89.1): a hidden source is never marked connected. Its
  // credentials and consent are handled once by the AD-32 upgrade runner.
  if (isHiddenSource('gmail')) return;
  // `provider` and `status` are already allowlisted in ALLOWED_JSON_PATHS, so
  // this filter really discriminates. The flag can be stale (GmailService
  // follows it with a keychain check) — accepted: consent alone grants no
  // access, and probing the keychain at startup is out of scope.
  const result = await deps.entityService.queryEntities({
    type: 'Integration',
    properties: { provider: 'gmail', status: 'connected' },
  });

  if (result?.success !== true) {
    throw new Error(
      `Failed to read Gmail activation state: ${result?.error ?? 'unknown error'}`
    );
  }

  const connected = (result.data?.entities?.length ?? 0) > 0;
  if (!connected) return;

  await grandfather(deps, 'gmail');
}

async function grandfatherMacContacts(
  deps: ConsentBackfillDependencies
): Promise<void> {
  // Mac Contacts has no Integration entity. Only a recorded import is evidence
  // of prior READ use (DW-164, epic FR32b). The write-back toggle is never
  // consulted: it has no disclosure or audit entry of its own.
  const lastImport = await deps.settingsService.getSetting(
    MAC_LAST_IMPORT_SETTING
  );

  // An unreadable `lastImportAt` fails the run (no seal, counter +1): sealing
  // past it would permanently skip a user who really did import.
  if (lastImport?.success !== true) {
    throw new Error(
      `Failed to read Mac Contacts activation state: ${lastImport?.error ?? 'unknown error'}`
    );
  }

  if (isImportTimestamp(lastImport.data)) {
    await grandfather(deps, 'mac_contacts');
  }
}

/**
 * `lastImportAt` is activation evidence only as a valid ISO-8601 UTC timestamp
 * in the shape every writer stores (`new Date().toISOString()`); disconnect
 * and reset clear it to `null`. The shape check comes first because V8's
 * `Date.parse` alone accepts junk such as `'0'`, `'2026'` or `'abc 2'`.
 * Anything else is not proof of an import and must never grandfather a
 * consent (Epic 62 retro item 22).
 *
 * Junk is "no evidence", NOT a failure: failing would keep the store unsealed
 * and hold the absence-allows branch open for every integration. A non-empty
 * malformed value is unexpected, so it is logged.
 */
function isImportTimestamp(data: unknown): boolean {
  if (typeof data !== 'string' || data === '') return false;
  if (ISO_UTC_TIMESTAMP.test(data) && !Number.isNaN(Date.parse(data))) {
    return true;
  }
  logger.warn(
    `Consent backfill ignored a malformed ${MAC_LAST_IMPORT_SETTING}: not Mac Contacts activation evidence`
  );
  return false;
}

/**
 * A single grandfathered grant. `grantConsent` owns the check-then-write
 * critical section (module-level mutex keyed on integration_type), so there is
 * deliberately NO "does it already exist?" pre-check here — one would sit
 * outside that lock and reintroduce the race it exists to close (AC12).
 */
async function grandfather(
  deps: ConsentBackfillDependencies,
  integrationType: IntegrationType
): Promise<void> {
  const result = await deps.consentService.grantConsent(
    integrationType,
    undefined,
    'grandfathered'
  );
  if (result?.success !== true) {
    throw new Error(
      `Failed to grandfather ${integrationType} consent: ${result?.error ?? 'unknown error'}`
    );
  }
}

async function writeSetting(
  deps: FailureCounterDependencies,
  key: string,
  value: unknown
): Promise<void> {
  const result = await deps.settingsService.setSetting({
    key,
    value,
    category: 'privacy',
  });
  if (result?.success !== true) {
    throw new Error(
      `Failed to write ${key}: ${result?.error ?? 'unknown error'}`
    );
  }
}

/**
 * Persist the consecutive-failure count. BEST EFFORT in its own try/catch: if
 * the settings write is what failed, the counter cannot increment, and that
 * case is explicitly out of scope for the threshold (AC11).
 */
async function recordOutcome(
  deps: FailureCounterDependencies,
  count: number
): Promise<void> {
  try {
    await writeSetting(deps, CONSENT_BACKFILL_FAILURE_COUNT_KEY, count);
  } catch (error) {
    logger.warn('Consent backfill could not persist its failure count', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** `null` = unreadable (failed read, throw, or malformed payload). */
async function readFailureCount(
  deps: FailureCounterDependencies
): Promise<number | null> {
  try {
    const result = await deps.settingsService.getSetting(
      CONSENT_BACKFILL_FAILURE_COUNT_KEY
    );
    return result?.success === true
      ? decodeConsentBackfillFailureCount(result.data)
      : null;
  } catch {
    return null;
  }
}

async function handleFailure(
  deps: FailureCounterDependencies,
  error: unknown
): Promise<void> {
  const message = error instanceof Error ? error.message : String(error);
  const previousFailures = await readFailureCount(deps);
  if (previousFailures === null) {
    logger.error(
      `${CONSENT_BACKFILL_FAILURE_MARKER}: consent backfill failed and its failure count is unreadable`,
      { error: message }
    );
    return;
  }

  const failures = previousFailures + 1;
  await recordOutcome(deps, failures);

  if (failures >= CONSENT_BACKFILL_FAILURE_THRESHOLD) {
    logger.error(
      `${CONSENT_BACKFILL_FAILURE_MARKER}: consent backfill has failed ${failures} times in a row`,
      { error: message, consecutive_failures: failures }
    );
    return;
  }

  logger.warn('Consent backfill failed; will retry on next startup', {
    error: message,
    consecutive_failures: failures,
  });
}
