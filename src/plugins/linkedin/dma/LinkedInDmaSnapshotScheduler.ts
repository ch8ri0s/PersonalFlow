// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedInDmaSnapshotScheduler — Story 59.4.
 *
 * Structurally mirrors `../../calendar/services/CalendarAutoSyncScheduler.ts`
 * EXACTLY: same `poll_interval`/`poll_ms` private fields, same
 * `start()`/`stop()`/`isRunning()`/`enable()`/`disable()` shape, same
 * injected-deps testability seam. It differs only where the story's ACs
 * require it to:
 *
 *   - The poll interval (`DMA_SCHEDULER_POLL_MS`, hourly) is NOT the pull
 *     cadence (`DMA_CADENCE_DAYS_DEFAULT`, 14-30 days) — the poll only asks
 *     "is a pull due yet?" against the last COMPLETE snapshot's `pulled_at`
 *     (59.2's snapshot store), never "fire every poll". This is what makes
 *     the schedule restart-safe (AC1): an app restart never resets the
 *     clock or double-pulls.
 *   - `tick()` gates on connection + consent + geo (not just "connected"
 *     like the calendar scheduler) and reacts to the DMA-specific lifecycle:
 *     expiry warning (AC4), expired consent (AC5), and API-detected
 *     revocation (AC6) — none of which the calendar scheduler has to model.
 *   - `dma_auto_sync_enabled` is DEFAULT ENABLED (only an explicit `false`
 *     disables) — the deliberate opposite of the calendar scheduler's
 *     opt-in flag, because connecting DMA is itself the opt-in action.
 *
 * `tick()`'s gate order (mirrors the story's Dev Notes lifecycle contract):
 *   (a) enabled?  (b) single-flight  (c) connected/consent/geo gates,
 *   including the expired-consent special case  (d) expiry warning
 *   (e) cadence-due check  (f) the pull itself, with revocation handling.
 * Every step is a silent skip (logged, not thrown) except the terminal
 * states (expired/revoked), which stop the scheduler and record a
 * lifecycle transition.
 */
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import { isDmaConsentExpired, isDmaConsentExpiringSoon } from './dmaConsent';
import type { DmaConsentSnapshot } from './dmaConsent';
import type { DmaEligibility } from './dmaGeoGate';
import type { DmaStatus } from './LinkedInDmaService';
import type {
  DmaPullErrorKind,
  PullConnectionsResult,
} from './LinkedInDmaSnapshotIngest';
import type { LinkedInDmaSnapshot } from '../../../repositories/LinkedInDmaSnapshotRepository';
import type { LinkedInDmaLifecycleEvent } from '../../../repositories/LinkedInDmaLifecycleEventRepository';
import { DMA_RECONSENT_THRESHOLD_DAYS } from './dmaConstants';
import {
  DMA_AUTO_SYNC_ENABLED_SETTING_KEY,
  DMA_CADENCE_DAYS_SETTING_KEY,
  DMA_EXPIRY_WARNED_AT_SETTING_KEY,
  DMA_EXPIRY_WARNING_DAYS_SETTING_KEY,
  DMA_SCHEDULER_POLL_MS,
  sanitizeCadenceDays,
  sanitizeWarningDays,
} from './dmaSchedulerConstants';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface DmaSchedulerSnapshotRepo {
  getLatestComplete(): LinkedInDmaSnapshot | null;
  getInProgress(): LinkedInDmaSnapshot[];
}

export interface DmaSchedulerSettingsService {
  getSetting(key: string): Promise<{ success: boolean; data?: unknown }>;
  setSetting(options: {
    key: string;
    value: unknown;
  }): Promise<{ success: boolean }>;
}

export interface LinkedInDmaSnapshotSchedulerDeps {
  /** Wraps `LinkedInDmaService.pullConnectionsSnapshot({ trigger:
   * 'scheduled' })` — never a direct snapshot write (the scheduler only
   * ever triggers 59.2's pull). */
  pull: () => Promise<ServiceResult<PullConnectionsResult>>;
  getStatus: () => Promise<DmaStatus>;
  getConsent: () => Promise<DmaConsentSnapshot | null>;
  checkEligibility: () => Promise<DmaEligibility>;
  snapshotRepo: DmaSchedulerSnapshotRepo;
  settingsService: DmaSchedulerSettingsService;
  /** Fired after a revoked-consent stop, once state has already been marked
   * honestly (`LinkedInDmaService.handleConsentRevoked`) — optional so
   * tests/callers that don't care about the side effect can omit it. */
  onRevoked?: () => Promise<void>;
  /** Story 59.4 (AC8): appends a lifecycle transition via
   * `LinkedInDmaLifecycleEventRepository`. The scheduler only ever records
   * `expiry_warned`/`consent_expired`/`consent_revoked`/`region_blocked`
   * itself — `paused`/`resumed` are recorded by the
   * `linkedin:dmaSetAutoSync` handler (an explicit user action, not
   * something the scheduler self-detects). A `region_blocked` row from a
   * MANUAL pull is written by `LinkedInDmaService` instead, so the two
   * paths never double-append. */
  recordLifecycleEvent: (
    event: LinkedInDmaLifecycleEvent,
    detail?: string
  ) => void;
}

export class LinkedInDmaSnapshotScheduler {
  readonly name = 'LinkedInDmaSnapshotScheduler';
  private readonly deps: LinkedInDmaSnapshotSchedulerDeps;
  private poll_interval: ReturnType<typeof setInterval> | null = null;
  private readonly poll_ms: number;

  /** Primary single-flight guard (AC7) — covers the window between "we
   * decided to pull" and 59.2's `in_progress` row actually existing.
   * `snapshotRepo.getInProgress()` is the secondary, cross-process/restart
   * safety net (Task 1.3). */
  private pullInFlight = false;

  /** De-dupe guard: `consent_expired` is recorded at most once per
   * expired-consent stretch, reset once `getConsent()`/`isDmaConsentExpired`
   * reports non-expired again (i.e., after a successful re-consent). */
  private expiredEventRecorded = false;

  constructor(
    deps: LinkedInDmaSnapshotSchedulerDeps,
    options?: { poll_ms?: number }
  ) {
    this.deps = deps;
    this.poll_ms = options?.poll_ms ?? DMA_SCHEDULER_POLL_MS;
  }

  async start(): Promise<void> {
    if (this.poll_interval) return;

    const enabled = await this.isAutoSyncEnabled();
    if (!enabled) {
      logger.info(
        'LinkedInDmaSnapshotScheduler: auto-sync disabled, not starting'
      );
      return;
    }

    const status = await this.deps.getStatus();
    if (!status.connected) {
      logger.info('LinkedInDmaSnapshotScheduler: not connected, not starting');
      return;
    }

    this.poll_interval = setInterval(() => {
      void this.tick();
    }, this.poll_ms);

    logger.info('LinkedInDmaSnapshotScheduler started');
  }

  stop(): void {
    if (this.poll_interval) {
      clearInterval(this.poll_interval);
      this.poll_interval = null;
      logger.info('LinkedInDmaSnapshotScheduler stopped');
    }
  }

  isRunning(): boolean {
    return this.poll_interval !== null;
  }

  async enable(): Promise<void> {
    await this.start();
  }

  disable(): void {
    this.stop();
  }

  private async tick(): Promise<void> {
    try {
      // (a) enabled?
      const enabled = await this.isAutoSyncEnabled();
      if (!enabled) {
        logger.info(
          'LinkedInDmaSnapshotScheduler: auto-sync disabled, stopping'
        );
        this.stop();
        return;
      }

      // (b) single-flight (AC7).
      if (this.pullInFlight) {
        logger.debug(
          'LinkedInDmaSnapshotScheduler: pull already in flight, skipping tick'
        );
        return;
      }
      if (this.deps.snapshotRepo.getInProgress().length > 0) {
        logger.debug(
          'LinkedInDmaSnapshotScheduler: an in_progress snapshot exists, skipping tick'
        );
        return;
      }

      // (c) gates: connected -> consent granted/not-expired -> geo-eligible.
      const status = await this.deps.getStatus();
      if (!status.connected) {
        logger.info(
          'LinkedInDmaSnapshotScheduler: not connected, skipping tick'
        );
        return;
      }

      const consent = await this.deps.getConsent();
      if (!consent?.granted) {
        logger.info(
          'LinkedInDmaSnapshotScheduler: consent not granted, skipping tick'
        );
        return;
      }

      if (isDmaConsentExpired(consent.expires_at)) {
        if (!this.expiredEventRecorded) {
          this.expiredEventRecorded = true;
          this.deps.recordLifecycleEvent('consent_expired');
        }
        logger.info(
          'LinkedInDmaSnapshotScheduler: consent expired, stopping (AC5)'
        );
        this.stop();
        return;
      }
      // Consent is valid again (e.g. a fresh re-consent) — re-arm the
      // expired-event de-dupe for the next time it lapses.
      this.expiredEventRecorded = false;

      const eligibility = await this.deps.checkEligibility();
      if (!eligibility.eligible) {
        logger.info(
          'LinkedInDmaSnapshotScheduler: geo-ineligible, skipping tick'
        );
        return;
      }

      // (d) approaching-expiry warning (AC4) — never blocks the cadence
      // check below; a warning and a due pull can both happen on the same
      // tick.
      await this.maybeWarnExpiry(consent);

      // (e) cadence-due check (AC1) — restart-safe by construction: reads
      // the last COMPLETE snapshot's `pulled_at`, never "time since process
      // start".
      const due = await this.isPullDue();
      if (!due) {
        logger.debug(
          'LinkedInDmaSnapshotScheduler: not due yet, skipping tick'
        );
        return;
      }

      // (f) the pull itself.
      await this.runPull();
    } catch (error) {
      logger.error('LinkedInDmaSnapshotScheduler tick error:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  private async isPullDue(): Promise<boolean> {
    const latest = this.deps.snapshotRepo.getLatestComplete();
    if (latest === null) return true; // first-ever automatic pull.
    const cadenceDays = await this.getCadenceDays();
    return Date.now() - latest.pulledAt >= cadenceDays * DAY_MS;
  }

  private async runPull(): Promise<void> {
    this.pullInFlight = true;
    try {
      const result = await this.deps.pull();

      if (!result.success) {
        if (result.code === 'consent_revoked') {
          await this.handleRevocation();
          return;
        }
        if (result.code === 'region_blocked') {
          this.handleRegionBlocked(result.error);
          return;
        }
        // Any other refusal (not_connected/consent_expired/not_eligible) is
        // a gate re-detected exactly at pull time (a narrow race with the
        // checks above) — already logged by the service itself; nothing
        // more to do here than note it.
        logger.info('LinkedInDmaSnapshotScheduler: scheduled pull refused', {
          code: result.code,
        });
        return;
      }

      const data = result.data;
      if (data?.status === 'failed') {
        const errorKind: DmaPullErrorKind | undefined = data.errorKind;

        if (errorKind === 'auth_revoked') {
          await this.handleRevocation();
          return;
        }
        if (errorKind === 'forbidden') {
          this.handleRegionBlocked(data.error);
          return;
        }
        if (errorKind === 'schema_mismatch') {
          // An APP-SIDE bug (our field mapping no longer matches LinkedIn's
          // response), not a user state: log loudly, touch NO consent state,
          // and deliberately keep the scheduler armed — stopping it would
          // present our own defect as a broken user connection.
          logger.error(
            'LinkedInDmaSnapshotScheduler: scheduled pull hit a response-schema mismatch (APP-SIDE BUG — consent untouched, scheduler left running)',
            { snapshot_id: data.snapshotId, error: data.error }
          );
          return;
        }
        // Transient failure (network error, exhausted 429 backoff, etc.) —
        // 59.2's existing domain. Just logged; the next cadence-due tick
        // retries naturally. NOT a revocation — the scheduler keeps running.
        logger.warn(
          'LinkedInDmaSnapshotScheduler: scheduled pull failed (transient)',
          { snapshot_id: data.snapshotId, error: data.error }
        );
      }
    } finally {
      this.pullInFlight = false;
    }
  }

  /**
   * AC6: stop immediately, mark state honestly (via `onRevoked`, which
   * wraps `LinkedInDmaService.handleConsentRevoked` — never a second
   * revocation computation here), and record the lifecycle transition. No
   * retry-loop: the scheduler is stopped, so no further tick can fire until
   * an explicit re-consent restarts it.
   */
  private async handleRevocation(): Promise<void> {
    this.stop();
    this.deps.recordLifecycleEvent('consent_revoked');
    await this.deps.onRevoked?.();
  }

  /**
   * HTTP 403: LinkedIn refused the request. Stop polling (retrying on a
   * cadence cannot help) and record the transition — but do NOT call
   * `onRevoked`. `onRevoked` wraps `LinkedInDmaService.handleConsentRevoked`,
   * which revokes the Consent entity and marks every DMA Integration
   * `consent_revoked`; doing that over a 403 is a lie we cannot support from
   * the wire alone (regional ineligibility and a withdrawn app permission
   * are indistinguishable here), and it pushes the user into a reconnect
   * loop that cannot succeed when the cause is regional. The durable marker
   * behind the `region_blocked` lifecycle state is written by
   * `LinkedInDmaService` on the pull itself, so the card reports it on the
   * next status read without a renderer-side pull.
   */
  private handleRegionBlocked(detail?: string): void {
    this.stop();
    this.deps.recordLifecycleEvent('region_blocked', detail);
    logger.warn(
      'LinkedInDmaSnapshotScheduler: LinkedIn refused the pull (HTTP 403) — stopped, recorded region_blocked, consent left intact',
      { detail }
    );
  }

  /**
   * AC4: surface the re-consent prompt once per consent grant. De-dupe key
   * is the consent's OWN `granted_at` (persisted as `dma_expiry_warned_at`)
   * — a successful re-consent changes `granted_at`, which naturally resets
   * this and re-arms the warning for the new grant's eventual expiry.
   */
  private async maybeWarnExpiry(consent: DmaConsentSnapshot): Promise<void> {
    const warningDays = await this.getWarningDays();
    const expiringSoon = isDmaConsentExpiringSoon(
      consent.expires_at,
      new Date(),
      warningDays
    );
    if (!expiringSoon) return;

    const grantedAtIso = new Date(consent.granted_at).toISOString();
    const alreadyWarnedFor = await this.getWarnedAt();
    if (alreadyWarnedFor === grantedAtIso) return;

    await this.deps.settingsService.setSetting({
      key: DMA_EXPIRY_WARNED_AT_SETTING_KEY,
      value: grantedAtIso,
    });
    this.deps.recordLifecycleEvent('expiry_warned');
    logger.info(
      'LinkedInDmaSnapshotScheduler: consent approaching expiry, surfaced re-consent prompt'
    );
  }

  private async getWarnedAt(): Promise<string | null> {
    try {
      const result = await this.deps.settingsService.getSetting(
        DMA_EXPIRY_WARNED_AT_SETTING_KEY
      );
      return result.success && typeof result.data === 'string'
        ? result.data
        : null;
    } catch {
      return null;
    }
  }

  private async getCadenceDays(): Promise<number> {
    try {
      const result = await this.deps.settingsService.getSetting(
        DMA_CADENCE_DAYS_SETTING_KEY
      );
      return sanitizeCadenceDays(result.success ? result.data : undefined);
    } catch {
      return sanitizeCadenceDays(undefined);
    }
  }

  private async getWarningDays(): Promise<number> {
    try {
      const result = await this.deps.settingsService.getSetting(
        DMA_EXPIRY_WARNING_DAYS_SETTING_KEY
      );
      return sanitizeWarningDays(
        result.success ? result.data : undefined,
        DMA_RECONSENT_THRESHOLD_DAYS
      );
    } catch {
      return DMA_RECONSENT_THRESHOLD_DAYS;
    }
  }

  /**
   * `dma_auto_sync_enabled` is DEFAULT ENABLED — connecting DMA is itself
   * the opt-in (unlike the calendar scheduler's opt-in flag). Only an
   * explicit `false` disables. Documented divergence from
   * `CalendarAutoSyncScheduler.isAutoSyncEnabled`, which defaults to
   * disabled/false on any non-`true` read.
   */
  private async isAutoSyncEnabled(): Promise<boolean> {
    try {
      const result = await this.deps.settingsService.getSetting(
        DMA_AUTO_SYNC_ENABLED_SETTING_KEY
      );
      return !(result.success && result.data === false);
    } catch {
      return true;
    }
  }
}
