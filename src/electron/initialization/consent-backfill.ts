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
 * - **Silent until activated.** A user with neither signal is grandfathered
 *   into NOTHING. Given that a stray Consent row used to open the LinkedIn
 *   extension's capture gate, minting records speculatively is a privacy
 *   defect, not a convenience.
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
import { ConsentService } from '../../services/kg/privacy/ConsentService';
import { getSharedAuditLogService } from '../handlers/migrated/privacyHandlers';
import type { AuditLogService } from '../../services/kg/privacy/AuditLogService';

/** Settings key: set to `true` once the backfill has completed in full. */
export const CONSENT_BACKFILL_SEAL_KEY = 'privacy.consentBackfill.v1';

/** Settings key: consecutive failed runs, reset to 0 on success. */
export const CONSENT_BACKFILL_FAILURE_COUNT_KEY =
  'privacy.consentBackfill.failureCount';

/** Greppable marker logged once the failure count reaches the threshold. */
export const CONSENT_BACKFILL_FAILURE_MARKER =
  'CONSENT_BACKFILL_REPEATED_FAILURE';

/** Consecutive failures tolerated quietly before the condition is surfaced. */
export const CONSENT_BACKFILL_FAILURE_THRESHOLD = 3;

const MAC_LAST_IMPORT_SETTING = 'macContacts.lastImportAt';
const MAC_WRITE_BACK_SETTING = 'macContacts.writeBackEnabled';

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

    // Seal LAST — anything above throwing leaves it unset so the next startup
    // retries (AC10).
    await writeSetting(deps, CONSENT_BACKFILL_SEAL_KEY, true);
    await recordOutcome(deps, 0);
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
  logger.info('Consent backfill scheduled (Gmail + Mac Contacts)');
}

/**
 * Assemble the dependencies from the initialized service bag.
 *
 * MUST be called after `registerHandlersWithFactory`: `getSharedAuditLogService`
 * throws until the privacy handlers register, and `createAuditEntry`
 * early-returns without it — so at the epic's originally stated hook point
 * (inside `initializeIntegrationServices`) a grandfathered grant could not be
 * audited at all. Returns `null` when the KG services are unavailable, so the
 * caller simply skips rather than crashing the bootstrap.
 */
export function buildConsentBackfillDeps(services: {
  db?: unknown;
  kgEntityService?: unknown;
  kgSettingsService?: unknown;
}): ConsentBackfillDependencies | null {
  if (
    !services.db ||
    !services.kgEntityService ||
    !services.kgSettingsService
  ) {
    logger.warn('Consent backfill skipped: KG services unavailable');
    return null;
  }

  let auditLogService: AuditLogService | undefined;
  try {
    auditLogService = getSharedAuditLogService()();
  } catch {
    // Handlers not registered yet — the grant still happens, but it would go
    // unaudited, so say so loudly rather than losing the trail silently.
    logger.warn(
      'Consent backfill has no AuditLogService — grandfathered grants will not be audited'
    );
  }

  return {
    entityService:
      services.kgEntityService as ConsentBackfillDependencies['entityService'],
    settingsService:
      services.kgSettingsService as ConsentBackfillDependencies['settingsService'],
    consentService: new ConsentService(
      services.db as never,
      services.kgEntityService as never,
      auditLogService
    ),
  };
}

/**
 * `getSetting` resolves to a ServiceResult whose `data` is `null` when the
 * setting is absent, and it is NOT a discriminated union — so both halves must
 * be checked explicitly. Fail closed: an unreadable seal means "not sealed",
 * and the run is idempotent anyway.
 */
async function isSealed(deps: ConsentBackfillDependencies): Promise<boolean> {
  const result = await deps.settingsService.getSetting(
    CONSENT_BACKFILL_SEAL_KEY
  );
  return result?.success === true && result.data === true;
}

async function grandfatherGmail(
  deps: ConsentBackfillDependencies
): Promise<void> {
  // `provider` and `status` are already allowlisted in ALLOWED_JSON_PATHS, so
  // this filter really discriminates. The flag can be stale (GmailService
  // follows it with a keychain check) — accepted: consent alone grants no
  // access, and probing the keychain at startup is out of scope.
  const result = await deps.entityService.queryEntities({
    type: 'Integration',
    properties: { provider: 'gmail', status: 'connected' },
  });

  const connected =
    result?.success === true && (result.data?.entities?.length ?? 0) > 0;
  if (!connected) return;

  await grandfather(deps, 'gmail');
}

async function grandfatherMacContacts(
  deps: ConsentBackfillDependencies
): Promise<void> {
  // Mac Contacts has no Integration entity — connectedness is settings plus an
  // OS permission, so EITHER signal counts as "already using it".
  const lastImport = await deps.settingsService.getSetting(
    MAC_LAST_IMPORT_SETTING
  );
  const writeBack = await deps.settingsService.getSetting(
    MAC_WRITE_BACK_SETTING
  );

  const imported =
    lastImport?.success === true && typeof lastImport.data === 'string';
  const writesBack = writeBack?.success === true && writeBack.data === true;

  if (!imported && !writesBack) return;

  await grandfather(deps, 'mac_contacts');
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
  deps: ConsentBackfillDependencies,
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
  deps: ConsentBackfillDependencies,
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

async function readFailureCount(
  deps: ConsentBackfillDependencies
): Promise<number> {
  try {
    const result = await deps.settingsService.getSetting(
      CONSENT_BACKFILL_FAILURE_COUNT_KEY
    );
    return result?.success === true && typeof result.data === 'number'
      ? result.data
      : 0;
  } catch {
    return 0;
  }
}

async function handleFailure(
  deps: ConsentBackfillDependencies,
  error: unknown
): Promise<void> {
  const message = error instanceof Error ? error.message : String(error);
  const failures = (await readFailureCount(deps)) + 1;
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
