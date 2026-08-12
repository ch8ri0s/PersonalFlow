// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedInDmaSnapshotScheduler tests — Story 59.4.
 *
 * Mirrors `tests/unit/plugins/calendar/CalendarAutoSyncScheduler.test.ts`'s
 * fake-timer + injected-mock style: `vi.useFakeTimers()`, no real waits,
 * every dependency a plain vitest mock (native-module-free). Pins the full
 * lifecycle truth table from the story's Dev Notes / Task 7.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import {
  LinkedInDmaSnapshotScheduler,
  type LinkedInDmaSnapshotSchedulerDeps,
} from '../../../../../src/plugins/linkedin/dma/LinkedInDmaSnapshotScheduler';
import type { LinkedInDmaSnapshot } from '../../../../../src/repositories/LinkedInDmaSnapshotRepository';
import {
  DMA_AUTO_SYNC_ENABLED_SETTING_KEY,
  DMA_CADENCE_DAYS_SETTING_KEY,
  DMA_EXPIRY_WARNED_AT_SETTING_KEY,
  DMA_EXPIRY_WARNING_DAYS_SETTING_KEY,
} from '../../../../../src/plugins/linkedin/dma/dmaSchedulerConstants';

const DAY_MS = 24 * 60 * 60 * 1000;

interface DmaConsentSnapshotLike {
  granted: boolean;
  granted_at: string | Date;
  expires_at: string | Date;
}

function makeConsent(
  overrides: Partial<DmaConsentSnapshotLike> = {}
): DmaConsentSnapshotLike {
  const now = Date.now();
  return {
    granted: true,
    granted_at: new Date(now - 300 * DAY_MS).toISOString(),
    expires_at: new Date(now + 200 * DAY_MS).toISOString(), // far from expiry/warning
    ...overrides,
  };
}

function makeSnapshot(
  overrides: Partial<LinkedInDmaSnapshot>
): LinkedInDmaSnapshot {
  return {
    id: 'snap-x',
    pulledAt: Date.now(),
    status: 'complete',
    connectionCount: 0,
    quotaState: null,
    createdAt: Date.now(),
    startedAt: Date.now(),
    finishedAt: Date.now(),
    connectionsSeen: 0,
    recordsInserted: 0,
    recordsUpdated: 0,
    trigger: 'scheduled',
    ...overrides,
  };
}

interface BuildOptions {
  pollMs?: number;
  connected?: boolean;
  consent?: DmaConsentSnapshotLike | null;
  eligible?: boolean;
  autoSyncEnabled?: boolean;
  cadenceDays?: number;
  warningDays?: number;
  latestComplete?: LinkedInDmaSnapshot | null;
  inProgress?: LinkedInDmaSnapshot[];
  pullImpl?: LinkedInDmaSnapshotSchedulerDeps['pull'];
}

function buildScheduler(opts: BuildOptions = {}) {
  const {
    pollMs = 100,
    connected = true,
    consent = makeConsent(),
    eligible = true,
    autoSyncEnabled = true,
    cadenceDays = 21,
    warningDays = 30,
    latestComplete = null,
    inProgress = [],
    pullImpl,
  } = opts;

  const pull = vi.fn(
    pullImpl ??
      (async () => ({
        success: true,
        data: {
          snapshotId: 'snap-default',
          status: 'complete' as const,
          connectionsSeen: 0,
          recordsInserted: 0,
          recordsUpdated: 0,
          recordsSkipped: 0,
          truncated: false,
          quotaState: { backoffEvents: 0 },
        },
      }))
  );

  const getStatus = vi.fn(async () => ({ connected }) as any);
  const getConsent = vi.fn(async () => consent);
  const checkEligibility = vi.fn(async () => ({
    eligible,
    // `as const` matters: without it the ternary widens to `string` and the
    // whole deps object silently fails to satisfy
    // `LinkedInDmaSnapshotSchedulerDeps` — invisible to `npm run typecheck`,
    // which excludes `tests/**`.
    reason: eligible ? ('attested' as const) : ('not_attested' as const),
    timezone_hint: false,
  }));

  const snapshotRepo = {
    getLatestComplete: vi.fn(() => latestComplete),
    getInProgress: vi.fn(() => inProgress),
  };

  const settingsStore = new Map<string, unknown>([
    [DMA_AUTO_SYNC_ENABLED_SETTING_KEY, autoSyncEnabled],
    [DMA_CADENCE_DAYS_SETTING_KEY, cadenceDays],
    [DMA_EXPIRY_WARNING_DAYS_SETTING_KEY, warningDays],
  ]);
  const settingsService = {
    getSetting: vi.fn(async (key: string) => ({
      success: true,
      data: settingsStore.has(key) ? settingsStore.get(key) : null,
    })),
    setSetting: vi.fn(
      async ({ key, value }: { key: string; value: unknown }) => {
        settingsStore.set(key, value);
        return { success: true };
      }
    ),
  };

  const onRevoked = vi.fn(async () => {});
  const recordLifecycleEvent = vi.fn();

  const scheduler = new LinkedInDmaSnapshotScheduler(
    {
      pull,
      getStatus,
      getConsent,
      checkEligibility,
      snapshotRepo,
      settingsService,
      onRevoked,
      recordLifecycleEvent,
    },
    { poll_ms: pollMs }
  );

  return {
    scheduler,
    pull,
    getStatus,
    getConsent,
    checkEligibility,
    snapshotRepo,
    settingsService,
    settingsStore,
    onRevoked,
    recordLifecycleEvent,
  };
}

/** Flush pending microtasks queued by the fake-timer-driven tick. */
async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('LinkedInDmaSnapshotScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  describe('cadence (AC1)', () => {
    it('does not pull within cadence (recent complete snapshot)', async () => {
      const { scheduler, pull } = buildScheduler({
        pollMs: 100,
        cadenceDays: 21,
        latestComplete: makeSnapshot({ pulledAt: Date.now() - 5 * DAY_MS }),
      });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(pull).not.toHaveBeenCalled();
    });

    it('pulls exactly once when the cadence is due', async () => {
      const { scheduler, pull } = buildScheduler({
        pollMs: 100,
        cadenceDays: 21,
        latestComplete: makeSnapshot({ pulledAt: Date.now() - 25 * DAY_MS }),
      });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(pull).toHaveBeenCalledTimes(1);
    });

    it('pulls on the first-ever tick when no complete snapshot exists yet', async () => {
      const { scheduler, pull } = buildScheduler({
        pollMs: 100,
        latestComplete: null,
      });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(pull).toHaveBeenCalledTimes(1);
    });

    it('is restart-safe: a NEW scheduler over the same snapshot repo reads pulled_at, stays not-due, and never resets the clock', async () => {
      const deps = buildScheduler({
        pollMs: 100,
        cadenceDays: 21,
        latestComplete: makeSnapshot({ pulledAt: Date.now() - 5 * DAY_MS }),
      });

      await deps.scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();
      expect(deps.pull).not.toHaveBeenCalled();

      // Simulate an app restart: stop the first scheduler and construct a
      // brand-new instance over the SAME persisted snapshot store.
      deps.scheduler.stop();
      const restarted = new LinkedInDmaSnapshotScheduler(
        {
          pull: deps.pull,
          getStatus: deps.getStatus,
          getConsent: deps.getConsent,
          checkEligibility: deps.checkEligibility,
          snapshotRepo: deps.snapshotRepo,
          settingsService: deps.settingsService,
          onRevoked: deps.onRevoked,
          recordLifecycleEvent: deps.recordLifecycleEvent,
        },
        { poll_ms: 100 }
      );

      deps.snapshotRepo.getLatestComplete.mockClear();
      await restarted.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      // The restarted instance consulted the persisted pulled_at (not a
      // fresh in-memory clock) and correctly stayed not-due.
      expect(deps.snapshotRepo.getLatestComplete).toHaveBeenCalledTimes(1);
      expect(deps.pull).not.toHaveBeenCalled();

      // And the SAME restarted instance pulls once the persisted pulled_at
      // says the cadence HAS elapsed — proving the not-due skip above came
      // from pulled_at, not from any restart-time suppression.
      deps.snapshotRepo.getLatestComplete.mockReturnValue(
        makeSnapshot({ pulledAt: Date.now() - 25 * DAY_MS })
      );
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();
      expect(deps.pull).toHaveBeenCalledTimes(1);

      restarted.stop();
    });

    it('falls back to the 21-day default cadence when no cadence setting exists: 20 days ago is not due', async () => {
      const { scheduler, pull, settingsStore } = buildScheduler({
        pollMs: 100,
        latestComplete: makeSnapshot({ pulledAt: Date.now() - 20 * DAY_MS }),
      });
      settingsStore.delete(DMA_CADENCE_DAYS_SETTING_KEY);

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(pull).not.toHaveBeenCalled();
    });

    it('falls back to the 21-day default cadence when no cadence setting exists: 22 days ago is due', async () => {
      const { scheduler, pull, settingsStore } = buildScheduler({
        pollMs: 100,
        latestComplete: makeSnapshot({ pulledAt: Date.now() - 22 * DAY_MS }),
      });
      settingsStore.delete(DMA_CADENCE_DAYS_SETTING_KEY);

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(pull).toHaveBeenCalledTimes(1);
    });
  });

  describe('pause/resume + persisted flag (AC2)', () => {
    it('start() does not arm when dma_auto_sync_enabled is explicitly false', async () => {
      const { scheduler, pull, settingsService } = buildScheduler({
        autoSyncEnabled: false,
      });

      await scheduler.start();

      expect(scheduler.isRunning()).toBe(false);
      expect(settingsService.getSetting).toHaveBeenCalledWith(
        DMA_AUTO_SYNC_ENABLED_SETTING_KEY
      );
      await vi.advanceTimersByTimeAsync(500);
      await flushMicrotasks();
      expect(pull).not.toHaveBeenCalled();
    });

    it('start() arms by DEFAULT when the setting is absent (connecting DMA is itself the opt-in)', async () => {
      const { scheduler, settingsStore } = buildScheduler({});
      settingsStore.delete(DMA_AUTO_SYNC_ENABLED_SETTING_KEY);

      await scheduler.start();

      expect(scheduler.isRunning()).toBe(true);
    });

    it('disable() clears the interval', async () => {
      const { scheduler } = buildScheduler({});
      await scheduler.start();
      expect(scheduler.isRunning()).toBe(true);

      scheduler.disable();
      expect(scheduler.isRunning()).toBe(false);
    });

    it('enable() re-arms', async () => {
      const { scheduler } = buildScheduler({});
      expect(scheduler.isRunning()).toBe(false);

      await scheduler.enable();
      expect(scheduler.isRunning()).toBe(true);
    });
  });

  describe('gate misses (AC3) — silent skip, no throw, no pull', () => {
    it('not connected (mid-run, after a successful start) — skip, no throw', async () => {
      const { scheduler, pull, getStatus } = buildScheduler({
        connected: true,
        latestComplete: null, // would otherwise be due
      });

      await scheduler.start();
      expect(scheduler.isRunning()).toBe(true);

      getStatus.mockResolvedValue({ connected: false });

      await expect(
        (async () => {
          await vi.advanceTimersByTimeAsync(100);
          await flushMicrotasks();
        })()
      ).resolves.not.toThrow();

      expect(pull).not.toHaveBeenCalled();
      // A gate miss is a per-tick skip, not a terminal state — the
      // scheduler itself keeps running (unlike expired/revoked).
      expect(scheduler.isRunning()).toBe(true);
    });

    it('consent not granted (null) — skip, no throw', async () => {
      const { scheduler, pull } = buildScheduler({
        consent: null,
        latestComplete: null,
      });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(pull).not.toHaveBeenCalled();
      expect(scheduler.isRunning()).toBe(true);
    });

    it('geo-ineligible — skip, no throw', async () => {
      const { scheduler, pull } = buildScheduler({
        eligible: false,
        latestComplete: null,
      });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(pull).not.toHaveBeenCalled();
      expect(scheduler.isRunning()).toBe(true);
    });
  });

  describe('expired consent (AC5)', () => {
    it('records consent_expired ONCE, stops the scheduler, and never pulls', async () => {
      const { scheduler, pull, recordLifecycleEvent } = buildScheduler({
        consent: makeConsent({
          expires_at: new Date(Date.now() - DAY_MS).toISOString(),
        }),
        latestComplete: null,
      });

      await scheduler.start();
      expect(scheduler.isRunning()).toBe(true);

      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(pull).not.toHaveBeenCalled();
      expect(scheduler.isRunning()).toBe(false);
      expect(recordLifecycleEvent).toHaveBeenCalledWith('consent_expired');
      expect(recordLifecycleEvent).toHaveBeenCalledTimes(1);
    });

    it('re-arms the consent_expired de-dupe after a valid re-consent: a second expiry records a second event', async () => {
      const expired = makeConsent({
        expires_at: new Date(Date.now() - DAY_MS).toISOString(),
      });
      const { scheduler, getConsent, recordLifecycleEvent } = buildScheduler({
        consent: expired,
        // Not due — isolates the lifecycle-event behavior from the pull.
        latestComplete: makeSnapshot({ pulledAt: Date.now() - DAY_MS }),
      });

      // Expiry #1: records the event once and stops.
      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();
      expect(scheduler.isRunning()).toBe(false);

      // Re-consent: consent is valid again; restart the (stopped) scheduler.
      getConsent.mockResolvedValue(makeConsent());
      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();
      expect(scheduler.isRunning()).toBe(true);

      // Expiry #2: the de-dupe was re-armed by the valid-consent tick above,
      // so this second lapse records a SECOND consent_expired event.
      getConsent.mockResolvedValue(
        makeConsent({
          expires_at: new Date(Date.now() - DAY_MS).toISOString(),
        })
      );
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(scheduler.isRunning()).toBe(false);
      const expiredCalls = recordLifecycleEvent.mock.calls.filter(
        (call) => call[0] === 'consent_expired'
      );
      expect(expiredCalls).toHaveLength(2);
    });
  });

  describe('single-flight (AC7)', () => {
    it('a tick fired while a pull is still in flight does not start a second pull', async () => {
      let resolvePull!: (value: unknown) => void;
      const pending = new Promise((resolve) => {
        resolvePull = resolve;
      });
      const { scheduler, pull } = buildScheduler({
        latestComplete: null, // always due
        pullImpl: () => pending as any,
      });

      await scheduler.start();

      // First tick starts the pull and leaves it open.
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();
      expect(pull).toHaveBeenCalledTimes(1);

      // A second tick fires while the first pull is still unresolved.
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();
      expect(pull).toHaveBeenCalledTimes(1);

      // Cleanup: resolve the held-open pull.
      resolvePull({
        success: true,
        data: {
          snapshotId: 's1',
          status: 'complete',
          connectionsSeen: 0,
          recordsInserted: 0,
          recordsUpdated: 0,
          recordsSkipped: 0,
          truncated: false,
          quotaState: { backoffEvents: 0 },
        },
      });
      await flushMicrotasks();
    });

    it('an in_progress snapshot row is a no-op tick (cross-process/restart safety)', async () => {
      const { scheduler, pull } = buildScheduler({
        latestComplete: null,
        inProgress: [makeSnapshot({ status: 'in_progress' })],
      });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(pull).not.toHaveBeenCalled();
    });
  });

  describe('expiry warning (AC4)', () => {
    function expiringConsent(
      grantedAtIso: string,
      daysUntilExpiry = 10
    ): DmaConsentSnapshotLike {
      return {
        granted: true,
        granted_at: grantedAtIso,
        expires_at: new Date(
          Date.now() + daysUntilExpiry * DAY_MS
        ).toISOString(),
      };
    }

    it('surfaces exactly ONE expiry_warned event across many ticks', async () => {
      const grantedAtIso = new Date(Date.now() - 355 * DAY_MS).toISOString();
      const { scheduler, recordLifecycleEvent, settingsService } =
        buildScheduler({
          consent: expiringConsent(grantedAtIso),
          warningDays: 30,
          // Not due — isolates the warning behavior from the pull.
          latestComplete: makeSnapshot({ pulledAt: Date.now() - DAY_MS }),
          cadenceDays: 21,
        });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(500); // 5 ticks
      await flushMicrotasks();

      const warnCalls = recordLifecycleEvent.mock.calls.filter(
        (call) => call[0] === 'expiry_warned'
      );
      expect(warnCalls).toHaveLength(1);
      expect(settingsService.setSetting).toHaveBeenCalledWith({
        key: DMA_EXPIRY_WARNED_AT_SETTING_KEY,
        value: grantedAtIso,
      });
    });

    it('falls back to the 30-day DMA_RECONSENT_THRESHOLD_DAYS window when no warning-days setting exists', async () => {
      const grantedAtIso = new Date(Date.now() - 355 * DAY_MS).toISOString();
      const { scheduler, recordLifecycleEvent, settingsService, settingsStore } =
        buildScheduler({
          // 25 days out: inside the 30-day fallback window, so the warning
          // only fires if the fallback threshold is actually applied.
          consent: expiringConsent(grantedAtIso, 25),
          latestComplete: makeSnapshot({ pulledAt: Date.now() - DAY_MS }),
          cadenceDays: 21,
        });
      settingsStore.delete(DMA_EXPIRY_WARNING_DAYS_SETTING_KEY);

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      const warnCalls = recordLifecycleEvent.mock.calls.filter(
        (call) => call[0] === 'expiry_warned'
      );
      expect(warnCalls).toHaveLength(1);
      expect(settingsService.setSetting).toHaveBeenCalledWith({
        key: DMA_EXPIRY_WARNED_AT_SETTING_KEY,
        value: grantedAtIso,
      });
    });

    it('suppresses the warning when warned_at already equals the current granted_at', async () => {
      const grantedAtIso = new Date(Date.now() - 355 * DAY_MS).toISOString();
      const { scheduler, recordLifecycleEvent, settingsStore } = buildScheduler(
        {
          consent: expiringConsent(grantedAtIso),
          warningDays: 30,
          latestComplete: makeSnapshot({ pulledAt: Date.now() - DAY_MS }),
          cadenceDays: 21,
        }
      );
      settingsStore.set(DMA_EXPIRY_WARNED_AT_SETTING_KEY, grantedAtIso);

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(300);
      await flushMicrotasks();

      const warnCalls = recordLifecycleEvent.mock.calls.filter(
        (call) => call[0] === 'expiry_warned'
      );
      expect(warnCalls).toHaveLength(0);
    });

    it('re-warns when granted_at changes (a fresh re-consent resets the de-dupe)', async () => {
      const oldGrantedAtIso = new Date(Date.now() - 355 * DAY_MS).toISOString();
      const { scheduler, recordLifecycleEvent, settingsStore, getConsent } =
        buildScheduler({
          consent: expiringConsent(oldGrantedAtIso),
          warningDays: 30,
          latestComplete: makeSnapshot({ pulledAt: Date.now() - DAY_MS }),
          cadenceDays: 21,
        });
      settingsStore.set(DMA_EXPIRY_WARNED_AT_SETTING_KEY, oldGrantedAtIso);

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();
      expect(
        recordLifecycleEvent.mock.calls.filter(
          (call) => call[0] === 'expiry_warned'
        )
      ).toHaveLength(0);

      // Simulate a successful re-consent: granted_at moves forward, still
      // within the warning window of ITS OWN expiry.
      const newGrantedAtIso = new Date(Date.now() - 340 * DAY_MS).toISOString();
      getConsent.mockResolvedValue(expiringConsent(newGrantedAtIso));

      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(
        recordLifecycleEvent.mock.calls.filter(
          (call) => call[0] === 'expiry_warned'
        )
      ).toHaveLength(1);
    });
  });

  describe('revocation (AC6)', () => {
    it('stops immediately, records consent_revoked, calls onRevoked, and never retries on later ticks', async () => {
      const { scheduler, pull, onRevoked, recordLifecycleEvent } =
        buildScheduler({
          latestComplete: null, // always due
          pullImpl: async () => ({
            success: true,
            data: {
              snapshotId: 'snap-revoked',
              status: 'failed' as const,
              connectionsSeen: 0,
              recordsInserted: 0,
              recordsUpdated: 0,
              recordsSkipped: 0,
              truncated: false,
              quotaState: { backoffEvents: 0 },
              error: 'HTTP 401',
              errorKind: 'auth_revoked' as const,
            },
          }),
        });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(scheduler.isRunning()).toBe(false);
      expect(onRevoked).toHaveBeenCalledTimes(1);
      expect(recordLifecycleEvent).toHaveBeenCalledWith('consent_revoked');

      // No retry-loop: further timer advances cannot fire another tick
      // because the interval is cleared.
      await vi.advanceTimersByTimeAsync(1000);
      await flushMicrotasks();
      expect(pull).toHaveBeenCalledTimes(1);
      expect(onRevoked).toHaveBeenCalledTimes(1);

      // Deletion safety: the scheduler itself never references, let alone
      // calls, any source-record deletion API — `onRevoked` is the only
      // side-effecting hook it invokes, and that wraps
      // LinkedInDmaService.handleConsentRevoked (verified deletion-free in
      // dmaPullConnections.test.ts).
    });

    it('a refusal coded consent_revoked (a pull-time re-detected gate) also triggers revocation handling', async () => {
      const { scheduler, onRevoked, recordLifecycleEvent } = buildScheduler({
        latestComplete: null,
        pullImpl: async () => ({
          success: false,
          error: 'LinkedIn DMA consent has been revoked.',
          code: 'consent_revoked',
        }),
      });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(scheduler.isRunning()).toBe(false);
      expect(onRevoked).toHaveBeenCalledTimes(1);
      expect(recordLifecycleEvent).toHaveBeenCalledWith('consent_revoked');
    });
  });

  describe('HTTP 403 is region_blocked, NOT revocation', () => {
    const forbiddenPull = async () => ({
      success: true,
      data: {
        snapshotId: 'snap-403',
        status: 'failed' as const,
        connectionsSeen: 0,
        recordsInserted: 0,
        recordsUpdated: 0,
        recordsSkipped: 0,
        truncated: false,
        quotaState: { backoffEvents: 0 },
        error: 'HTTP 403',
        errorKind: 'forbidden' as const,
      },
    });

    it('stops the scheduler, records region_blocked, and NEVER calls onRevoked', async () => {
      const { scheduler, pull, onRevoked, recordLifecycleEvent } =
        buildScheduler({
          latestComplete: null, // always due
          pullImpl: forbiddenPull as any,
        });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(pull).toHaveBeenCalledTimes(1);
      expect(scheduler.isRunning()).toBe(false);
      expect(recordLifecycleEvent).toHaveBeenCalledWith(
        'region_blocked',
        'HTTP 403'
      );

      // THE POINT OF THIS WORKSTREAM: `onRevoked` wraps
      // LinkedInDmaService.handleConsentRevoked, which revokes the Consent
      // entity and marks every DMA Integration `consent_revoked`. A 403 is
      // not attributable (regional ineligibility vs. withdrawn permission),
      // so it must never destroy that state.
      expect(onRevoked).not.toHaveBeenCalled();
      expect(
        recordLifecycleEvent.mock.calls.filter(
          (call) => call[0] === 'consent_revoked'
        )
      ).toHaveLength(0);
    });

    it('does not retry on later ticks (the interval is cleared)', async () => {
      const { scheduler, pull, onRevoked } = buildScheduler({
        latestComplete: null,
        pullImpl: forbiddenPull as any,
      });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();
      await vi.advanceTimersByTimeAsync(1000);
      await flushMicrotasks();

      expect(pull).toHaveBeenCalledTimes(1);
      expect(onRevoked).not.toHaveBeenCalled();
    });

    it('a refusal coded region_blocked is handled the same way (no revocation)', async () => {
      const { scheduler, onRevoked, recordLifecycleEvent } = buildScheduler({
        latestComplete: null,
        pullImpl: async () => ({
          success: false,
          error: 'LinkedIn refused this request (HTTP 403).',
          code: 'region_blocked',
        }),
      });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(scheduler.isRunning()).toBe(false);
      expect(recordLifecycleEvent).toHaveBeenCalledWith(
        'region_blocked',
        'LinkedIn refused this request (HTTP 403).'
      );
      expect(onRevoked).not.toHaveBeenCalled();
    });

    it('REGRESSION GUARD: HTTP 401 / auth_revoked still revokes exactly as before', async () => {
      const { scheduler, onRevoked, recordLifecycleEvent } = buildScheduler({
        latestComplete: null,
        pullImpl: async () => ({
          success: true,
          data: {
            snapshotId: 'snap-401',
            status: 'failed' as const,
            connectionsSeen: 0,
            recordsInserted: 0,
            recordsUpdated: 0,
            recordsSkipped: 0,
            truncated: false,
            quotaState: { backoffEvents: 0 },
            error: 'HTTP 401',
            errorKind: 'auth_revoked' as const,
          },
        }),
      });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(scheduler.isRunning()).toBe(false);
      expect(onRevoked).toHaveBeenCalledTimes(1);
      expect(recordLifecycleEvent).toHaveBeenCalledWith('consent_revoked');
      expect(
        recordLifecycleEvent.mock.calls.filter(
          (call) => call[0] === 'region_blocked'
        )
      ).toHaveLength(0);
    });
  });

  describe('schema_mismatch is an app-side bug, not a user state', () => {
    const schemaMismatchPull = async () => ({
      success: true,
      data: {
        snapshotId: 'snap-schema',
        status: 'failed' as const,
        connectionsSeen: 0,
        recordsInserted: 0,
        recordsUpdated: 0,
        recordsSkipped: 0,
        truncated: false,
        quotaState: { backoffEvents: 0 },
        error: 'unrecognized CONNECTIONS field keys',
        errorKind: 'schema_mismatch' as const,
      },
    });

    it('keeps the scheduler running, touches no consent, and records no lifecycle transition', async () => {
      const { scheduler, pull, onRevoked, recordLifecycleEvent } =
        buildScheduler({
          latestComplete: null,
          pullImpl: schemaMismatchPull as any,
        });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(pull).toHaveBeenCalledTimes(1);
      expect(scheduler.isRunning()).toBe(true);
      expect(onRevoked).not.toHaveBeenCalled();
      expect(recordLifecycleEvent).not.toHaveBeenCalled();
    });

    it('retries naturally on the next due tick rather than stopping permanently', async () => {
      const { scheduler, pull } = buildScheduler({
        latestComplete: null, // always due
        pullImpl: schemaMismatchPull as any,
      });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(300);
      await flushMicrotasks();

      expect(pull.mock.calls.length).toBeGreaterThan(1);
      expect(scheduler.isRunning()).toBe(true);
    });
  });

  describe('transient failures are NOT revocation', () => {
    it('errorKind "other" keeps the scheduler running and never calls onRevoked', async () => {
      const { scheduler, pull, onRevoked, recordLifecycleEvent } =
        buildScheduler({
          latestComplete: null,
          pullImpl: async () => ({
            success: true,
            data: {
              snapshotId: 'snap-transient',
              status: 'failed' as const,
              connectionsSeen: 0,
              recordsInserted: 0,
              recordsUpdated: 0,
              recordsSkipped: 0,
              truncated: false,
              quotaState: { backoffEvents: 3 },
              error: 'network error',
              errorKind: 'other' as const,
            },
          }),
        });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(pull).toHaveBeenCalledTimes(1);
      expect(scheduler.isRunning()).toBe(true);
      expect(onRevoked).not.toHaveBeenCalled();
      expect(
        recordLifecycleEvent.mock.calls.filter(
          (call) => call[0] === 'consent_revoked'
        )
      ).toHaveLength(0);
    });

    it('a rejected pull() call is swallowed by tick() and the scheduler keeps running', async () => {
      const unhandled = vi.fn();
      process.on('unhandledRejection', unhandled);

      const { scheduler, pull, onRevoked } = buildScheduler({
        latestComplete: null,
        pullImpl: async () => {
          throw new Error('boom');
        },
      });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(pull).toHaveBeenCalledTimes(1);
      expect(scheduler.isRunning()).toBe(true);
      expect(onRevoked).not.toHaveBeenCalled();
      expect(unhandled).not.toHaveBeenCalled();

      process.off('unhandledRejection', unhandled);
    });
  });
});
