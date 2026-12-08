// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 5.14: Post-onboarding Gmail deep-scan prelude for `DuplicateScanService`.
 *
 * Extracted from `DuplicateScanService.ts` to keep that file under the
 * 500-line ESLint ceiling. The functions here are pure (no class state) —
 * they take the deps + small inputs as arguments. The dedup service owns
 * the storage of `DeepScanDeps` and decides when to invoke the prelude.
 *
 * Per AC5: every public function in this module is "infallible" — errors
 * are logged at warn level and swallowed so the dedup pipeline can always
 * continue with the current contact set.
 */
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { Entity } from '../../../types/kg';
import { logger } from '../../../utils/logger';
import { isHiddenSource } from '../../../shared/hiddenSources';

/**
 * Story 5.14: Setting key signalling that the next dedup full scan must
 * trigger a full-mailbox Gmail re-scan first. Set when Gmail onboarding
 * completes (frontend); cleared after the deep scan resolves (backend).
 */
export const GMAIL_DEEP_SCAN_PENDING_KEY = 'gmail_deep_scan_pending';

/**
 * Story 5.14: Setting key recording the ISO timestamp of the most-recent deep
 * scan. Acts as a "has run before" marker — onboarding only sets the pending
 * flag when this is unset, so re-onboarding never re-triggers the deep scan.
 */
export const GMAIL_DEEP_SCAN_COMPLETED_AT_KEY = 'gmail_deep_scan_completed_at';

/**
 * Story 5.14: subset of GmailScanService surfaced to the dedup pipeline. We
 * keep the interface narrow so we never reach for fields the deep-scan path
 * doesn't actually need, and so unit tests can mock with a 2-method object.
 */
export interface GmailScanServiceLike {
  startScan(options?: { incremental?: boolean }): Promise<ServiceResult<void>>;
  onProgress(callback: (progress: { status: string }) => void): void;
}

/**
 * Story 5.14: Optional dependencies the dedup pipeline needs to run the
 * one-time post-onboarding Gmail deep scan. All three are required for the
 * deep scan to fire; if any is missing we skip the prelude entirely (existing
 * behaviour). The Gmail scan service is supplied via a getter so the late-
 * loaded GmailPlugin can populate it after CSV import services are built.
 */
export interface DeepScanDeps {
  settingsService: {
    getSetting: (
      key: string,
      userId?: string
    ) => Promise<ServiceResult<unknown>>;
    setSetting: (options: {
      key: string;
      value: unknown;
      category?: string;
      description?: string;
    }) => Promise<ServiceResult<unknown>>;
    deleteSetting: (
      key: string,
      userId?: string
    ) => Promise<ServiceResult<void>>;
  };
  entityService: {
    queryEntities: (query: {
      type: string;
      properties?: Record<string, unknown>;
    }) => Promise<ServiceResult<{ entities: Entity[] }>>;
  };
  getGmailScanService: () => GmailScanServiceLike | null;
}

/**
 * Read the deep-scan flag and, when set with a connected Gmail Integration,
 * run a full-mailbox Gmail scan before dedup. The flag clears on every
 * terminal outcome (success, error, cancelled, no-Gmail) so dedup is never
 * blocked permanently by an upstream failure (AC5, AC6, AC8).
 *
 * Returns when it is safe for the caller to proceed with the existing dedup
 * pipeline. Never throws.
 */
export async function maybeRunDeepGmailScan(
  deps: DeepScanDeps | null
): Promise<void> {
  if (!deps) {
    // No deps wired (MCP runtime, tests without setDeepScanDeps, etc.) —
    // existing behaviour, no Gmail prelude.
    return;
  }

  // AD-31 (Story 89.1): Gmail is a hidden source — no mailbox scan. The
  // pending flag is left untouched so an un-hidden Gmail still runs it once.
  if (isHiddenSource('gmail')) return;

  const flagSet = await readPendingFlag(deps);
  if (!flagSet) {
    // AC7: flag absent → no behaviour change.
    return;
  }

  logger.info(
    'Deep scan: pending flag detected, checking for connected Gmail integration'
  );

  const hasConnectedGmail = await hasConnectedGmailIntegration(deps);

  if (!hasConnectedGmail) {
    // AC8: no Gmail integration → clear the flag and proceed with dedup.
    logger.info(
      'Deep scan skipped: no connected Gmail Integration; clearing flag'
    );
    await clearDeepScanFlags(deps);
    return;
  }

  // AC2/AC4: kick off the deep scan and await its terminal status.
  await runDeepGmailScan(deps);
  // AC6: clear the flag on every terminal outcome — completed, error, or
  // cancelled — so we only ever attempt this once per integration.
  await clearDeepScanFlags(deps);
}

async function readPendingFlag(deps: DeepScanDeps): Promise<boolean> {
  try {
    const flagResult = await deps.settingsService.getSetting(
      GMAIL_DEEP_SCAN_PENDING_KEY
    );
    const value = flagResult.success ? flagResult.data : null;
    // Coerce to boolean. Settings stored via the renderer-facing
    // kg:settings:update path serialise as the string 'true'; some early
    // call sites may write the boolean true directly. Accept either.
    return value === 'true' || value === true;
  } catch (err) {
    logger.warn('Deep scan: failed to read pending flag, skipping prelude', {
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

async function hasConnectedGmailIntegration(
  deps: DeepScanDeps
): Promise<boolean> {
  try {
    const result = await deps.entityService.queryEntities({
      type: 'Integration',
      properties: { provider: 'gmail', status: 'connected' },
    });
    return result.success && (result.data?.entities?.length ?? 0) > 0;
  } catch (err) {
    logger.warn('Deep scan: failed to query Gmail integration', {
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

/**
 * Trigger a full-mailbox Gmail scan and resolve when the scan reaches a
 * terminal status. Per AC5 this never throws — Gmail-API failures are
 * logged at warn level and dedup proceeds with the current contact set.
 */
async function runDeepGmailScan(deps: DeepScanDeps): Promise<void> {
  const gmailScanService = deps.getGmailScanService();
  if (!gmailScanService) {
    logger.warn(
      'Deep scan: GmailScanService unavailable (plugin not loaded?); skipping'
    );
    return;
  }

  return new Promise<void>((resolve) => {
    let settled = false;
    const settle = (): void => {
      if (settled) return;
      settled = true;
      resolve();
    };

    // Subscribe BEFORE startScan so we never miss a terminal event for an
    // already-finished scan.
    const onProgress = (progress: { status: string }): void => {
      if (
        progress.status === 'completed' ||
        progress.status === 'error' ||
        progress.status === 'cancelled'
      ) {
        logger.info('Deep scan: terminal status received', {
          status: progress.status,
        });
        settle();
      }
    };

    try {
      gmailScanService.onProgress(onProgress);
    } catch (err) {
      logger.warn('Deep scan: onProgress subscription failed', {
        error: err instanceof Error ? err.message : String(err),
      });
      settle();
      return;
    }

    gmailScanService
      .startScan({ incremental: false })
      .then((result) => {
        if (!result.success) {
          // Start itself failed (e.g. another scan in progress, no token).
          // Per AC5 we swallow the error and let dedup continue.
          logger.warn('Deep scan: startScan returned failure', {
            error: result.error,
          });
          settle();
        }
        // On success, the onProgress subscription resolves the promise.
      })
      .catch((err) => {
        logger.warn('Deep scan: startScan threw', {
          error: err instanceof Error ? err.message : String(err),
        });
        settle();
      });
  });
}

async function clearDeepScanFlags(deps: DeepScanDeps): Promise<void> {
  try {
    await deps.settingsService.deleteSetting(GMAIL_DEEP_SCAN_PENDING_KEY);
  } catch (err) {
    logger.warn('Deep scan: failed to clear pending flag', {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  try {
    await deps.settingsService.setSetting({
      key: GMAIL_DEEP_SCAN_COMPLETED_AT_KEY,
      value: new Date().toISOString(),
      category: 'integrations',
      description:
        'ISO timestamp of the most recent post-onboarding Gmail deep scan (Story 5.14)',
    });
  } catch (err) {
    logger.warn('Deep scan: failed to record completed_at timestamp', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
