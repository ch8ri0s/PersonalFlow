// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA — status computation + revocation marking (Story 59.1/59.4).
 *
 * Extracted from `LinkedInDmaService.ts` (Story 59.4 added scheduler/
 * lifecycle surface area to that class, pushing it over the `max-lines`
 * ESLint budget). Free functions parameterized over the narrow
 * `entityService`/`settingsService` slice of `PluginContext` callers already
 * have — no class state. Behavior is unchanged from the pre-59.4 class
 * methods this replaces (`getDmaStatus`/`handleConsentRevoked` and their
 * private settings-reading helpers) — a structural move only.
 */
import type { EntityService } from '../../../services/kg/EntityService.types';
import type { SettingsService } from '../../../services/kg/SettingsService';
import {
  getDmaConsent,
  isDmaConsentExpired,
  isDmaConsentExpiringSoon,
  revokeDmaConsent,
} from './dmaConsent';
import {
  computeDmaLifecycleState,
  DMA_LAST_PULL_TRUNCATED_COUNT_SETTING_KEY,
  DMA_REGION_BLOCKED_AT_SETTING_KEY,
  type DmaLifecycleState,
} from './dmaLifecycleState';
import {
  DMA_INTEGRATION_TYPE,
  DMA_RECONSENT_THRESHOLD_DAYS,
} from './dmaConstants';
import {
  DMA_AUTO_SYNC_ENABLED_SETTING_KEY,
  DMA_CADENCE_DAYS_SETTING_KEY,
  DMA_EXPIRY_WARNING_DAYS_SETTING_KEY,
  sanitizeCadenceDays,
  sanitizeWarningDays,
} from './dmaSchedulerConstants';

export interface DmaConsentStatus {
  granted: boolean;
  granted_at: string | Date;
  expires_at: string | Date;
  expired: boolean;
  expiring_soon: boolean;
}

export interface DmaStatus {
  connected: boolean;
  status: 'disconnected' | 'connected' | 'expired' | 'consent_revoked';
  integration_id?: string;
  consent: DmaConsentStatus | null;
  /** Story 59.4: the full honest lifecycle state, derived in ONE place
   * (`computeDmaLifecycleState`) — never collapsed into a generic error. */
  lifecycle_state: DmaLifecycleState;
  /** Story 59.4: `dma_auto_sync_enabled` setting, default-enabled (only an
   * explicit `false` disables — connecting DMA is itself the opt-in). */
  auto_sync_enabled: boolean;
  /** Story 59.4: `dma_cadence_days` setting, sanitized to a positive
   * integer (falls back to `DMA_CADENCE_DAYS_DEFAULT`). */
  cadence_days: number;
  /** ISO timestamp of the last HTTP-403 pull refusal, or null when none is
   * outstanding. Drives `lifecycle_state === 'region_blocked'`; exposed
   * separately so the UI can date the refusal without re-deriving it. */
  region_blocked_at: string | null;
  /** Connection count of the last pull that stopped at the per-run cap, or
   * null when the last pull was not truncated. */
  last_pull_truncated_count: number | null;
}

export interface DmaStatusDeps {
  entityService: EntityService;
  settingsService: SettingsService;
}

/**
 * `dma_auto_sync_enabled` is DEFAULT ENABLED — connecting DMA is itself the
 * opt-in, unlike the calendar scheduler's opt-in flag. Only an explicit
 * `false` disables auto-sync/reports `paused`.
 */
async function isAutoSyncEnabled(
  settingsService: SettingsService
): Promise<boolean> {
  const result = await settingsService.getSetting(
    DMA_AUTO_SYNC_ENABLED_SETTING_KEY
  );
  return !(result.success && result.data === false);
}

async function getCadenceDays(
  settingsService: SettingsService
): Promise<number> {
  const result = await settingsService.getSetting(DMA_CADENCE_DAYS_SETTING_KEY);
  return sanitizeCadenceDays(result.success ? result.data : undefined);
}

async function getExpiryWarningDays(
  settingsService: SettingsService
): Promise<number> {
  const result = await settingsService.getSetting(
    DMA_EXPIRY_WARNING_DAYS_SETTING_KEY
  );
  return sanitizeWarningDays(
    result.success ? result.data : undefined,
    DMA_RECONSENT_THRESHOLD_DAYS
  );
}

/** ISO timestamp of the outstanding HTTP-403 refusal, or null. Anything
 * that isn't a non-empty string reads as "not blocked" — a cleared setting
 * is persisted as `null`, and a corrupt value must never strand the user in
 * a blocked state they cannot leave. */
async function getRegionBlockedAt(
  settingsService: SettingsService
): Promise<string | null> {
  const result = await settingsService.getSetting(
    DMA_REGION_BLOCKED_AT_SETTING_KEY
  );
  const value = result.success ? result.data : null;
  return typeof value === 'string' && value.length > 0 ? value : null;
}

async function getLastPullTruncatedCount(
  settingsService: SettingsService
): Promise<number | null> {
  const result = await settingsService.getSetting(
    DMA_LAST_PULL_TRUNCATED_COUNT_SETTING_KEY
  );
  const value = result.success ? result.data : null;
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

/** The pull-outcome fields this module persists, read back out of a
 * `PullConnectionsResult` by the caller. Structurally typed (not imported
 * from `LinkedInDmaSnapshotIngest`) so the reaction sites depend on the
 * VALUES the contract carries, not on that module's evolving type. */
export interface DmaPullOutcome {
  status: 'complete' | 'failed';
  errorKind?: string;
  connectionsSeen?: number;
  truncated?: boolean;
}

/**
 * Persist the durable, user-visible consequences of one pull run.
 *
 * - HTTP 403 (`forbidden`) SETS `dma_region_blocked_at`. It deliberately
 *   does NOT revoke consent or delete keychain tokens: a 403 is not
 *   attributable from the wire alone (regional ineligibility vs. a
 *   withdrawn app permission), and destroying local consent state over it
 *   forces a reconnect loop that cannot succeed when the cause is regional.
 * - A `complete` run CLEARS the marker — the block is demonstrably gone.
 * - `auth_revoked`/`schema_mismatch`/`other` leave the marker untouched:
 *   revocation has its own honest state, and a schema mismatch is our bug,
 *   not a user state.
 */
export async function applyDmaPullOutcome(
  settingsService: SettingsService,
  outcome: DmaPullOutcome
): Promise<void> {
  if (outcome.status === 'failed' && outcome.errorKind === 'forbidden') {
    await settingsService.setSetting({
      key: DMA_REGION_BLOCKED_AT_SETTING_KEY,
      value: new Date().toISOString(),
    });
    return;
  }

  if (outcome.status !== 'complete') return;

  await settingsService.setSetting({
    key: DMA_REGION_BLOCKED_AT_SETTING_KEY,
    value: null,
  });
  await settingsService.setSetting({
    key: DMA_LAST_PULL_TRUNCATED_COUNT_SETTING_KEY,
    value: outcome.truncated === true ? (outcome.connectionsSeen ?? 0) : null,
  });
}

/** Clear the HTTP-403 marker — called after a fresh OAuth connect, which
 * is one of the two remedies the card offers. */
export async function clearDmaRegionBlocked(
  settingsService: SettingsService
): Promise<void> {
  await settingsService.setSetting({
    key: DMA_REGION_BLOCKED_AT_SETTING_KEY,
    value: null,
  });
}

export async function computeDmaStatus(
  deps: DmaStatusDeps
): Promise<DmaStatus> {
  const { entityService, settingsService } = deps;

  const integrationResult = await entityService.queryEntities({
    type: 'Integration',
    properties: { provider: DMA_INTEGRATION_TYPE },
  });

  const integrations =
    integrationResult.success && integrationResult.data
      ? integrationResult.data.entities
      : [];

  const connectedIntegration = integrations.find(
    (entity) => entity.properties?.status === 'connected'
  );
  const revokedIntegration = integrations.find(
    (entity) => entity.properties?.status === 'consent_revoked'
  );
  const integration =
    connectedIntegration ?? revokedIntegration ?? integrations[0];

  const [
    autoSyncEnabled,
    cadenceDays,
    warningDays,
    regionBlockedAt,
    truncatedCount,
  ] = await Promise.all([
    isAutoSyncEnabled(settingsService),
    getCadenceDays(settingsService),
    getExpiryWarningDays(settingsService),
    getRegionBlockedAt(settingsService),
    getLastPullTruncatedCount(settingsService),
  ]);

  const consentSnapshot = await getDmaConsent(entityService);
  const consent: DmaConsentStatus | null = consentSnapshot
    ? {
        granted: consentSnapshot.granted,
        granted_at: consentSnapshot.granted_at,
        expires_at: consentSnapshot.expires_at,
        expired: isDmaConsentExpired(consentSnapshot.expires_at),
        expiring_soon: isDmaConsentExpiringSoon(
          consentSnapshot.expires_at,
          new Date(),
          warningDays
        ),
      }
    : null;

  if (!integration) {
    const status: DmaStatus['status'] = 'disconnected';
    return {
      connected: false,
      status,
      consent,
      lifecycle_state: computeDmaLifecycleState({
        status,
        consentExpiringSoon: false,
        autoSyncEnabled,
        regionBlocked: regionBlockedAt !== null,
      }),
      auto_sync_enabled: autoSyncEnabled,
      cadence_days: cadenceDays,
      region_blocked_at: regionBlockedAt,
      last_pull_truncated_count: truncatedCount,
    };
  }

  // Story 59.4 (AC6/Task 5.1): a revoked Integration marker is the durable
  // signal — a revoked consent already makes getDmaConsent() return null,
  // so this branch is checked BEFORE the expired branch, never collapsed
  // into it.
  let status: DmaStatus['status'];
  if (integration.properties?.status === 'consent_revoked') {
    status = 'consent_revoked';
  } else if (consent?.expired) {
    status = 'expired';
  } else {
    status =
      integration.properties?.status === 'connected'
        ? 'connected'
        : 'disconnected';
  }

  return {
    connected: status === 'connected',
    status,
    integration_id: integration.id,
    consent,
    lifecycle_state: computeDmaLifecycleState({
      status,
      consentExpiringSoon: Boolean(consent?.expiring_soon),
      autoSyncEnabled,
      regionBlocked: regionBlockedAt !== null,
    }),
    auto_sync_enabled: autoSyncEnabled,
    cadence_days: cadenceDays,
    region_blocked_at: regionBlockedAt,
    last_pull_truncated_count: truncatedCount,
  };
}

/**
 * Story 59.4 (AC6/Task 4.2): react to an API-detected consent revocation
 * honestly — reuses 59.1's `revokeDmaConsent` (never a second consent/
 * revocation computation) and marks every DMA Integration entity
 * `consent_revoked` + `revoked_detected_at` so `computeDmaStatus` reports
 * the revocation even though the Consent entity itself is now gone (revoked
 * consents are excluded from `getDmaConsent`'s query). Deliberately does
 * NOT touch keychain tokens or source records — token cleanup stays
 * `disconnectDma`'s job, and source-record deletion stays user-offered
 * (59.1 AC6) — this function only marks state, it never deletes.
 */
export async function handleDmaConsentRevoked(
  entityService: EntityService
): Promise<void> {
  await revokeDmaConsent(entityService);

  const integrationResult = await entityService.queryEntities({
    type: 'Integration',
    properties: { provider: DMA_INTEGRATION_TYPE },
  });
  const integrations =
    integrationResult.success && integrationResult.data
      ? integrationResult.data.entities
      : [];

  for (const integration of integrations) {
    await entityService.updateEntity(integration.id, {
      status: 'consent_revoked',
      revoked_detected_at: new Date(),
    });
  }
}
