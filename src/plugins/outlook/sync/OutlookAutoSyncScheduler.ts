// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * OutlookAutoSyncScheduler — the automatic Outlook sync triggers (Story 54.5).
 *
 * Two triggers, both calling the runner's single-flight `runNow()` — there is
 * no second sync path, and the runner's consent / reauth / connection gates
 * apply unchanged:
 *  - an interval (default 15 min). The first tick is jittered by ±10% so
 *    several app instances do not hit Graph at the same instant;
 *  - app focus, debounced (default 2 s) so a burst of focus events gives one
 *    run, and skipped when the last completed run is under 5 minutes old.
 *
 * The plugin setting `autoSync` (host key `plugin.outlook.autoSync`, written
 * by the renderer) is read on EVERY trigger: default-on, only an explicit
 * `'false'` disables, so a toggle takes effect on the next trigger without a
 * restart. A setting that cannot be read skips the trigger (it never runs
 * while the user may have switched it off).
 *
 * Each background run is bracketed by `started` / `finished` progress events
 * so the renderer refreshes the Outlook card. A skip (not connected, consent,
 * reauth) is logged at debug only; a failed run is logged and the next
 * trigger proceeds normally. `start()` / `stop()` are idempotent; `stop()`
 * clears every timer and releases the focus subscription.
 */
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { PluginSettingsAccessor } from '../../core/types';
import type {
  OutlookSyncData,
  OutlookSyncSkipReason,
  OutlookSyncStatusData,
} from './OutlookSyncRunner';

/** Plugin setting key (the host prefixes it with `plugin.outlook.`). */
export const OUTLOOK_AUTO_SYNC_KEY = 'autoSync';

export const OUTLOOK_AUTO_SYNC_INTERVAL_MS = 15 * 60_000;
export const OUTLOOK_FOCUS_DEBOUNCE_MS = 2_000;
export const OUTLOOK_FOCUS_MIN_AGE_MS = 5 * 60_000;
const INITIAL_JITTER_RATIO = 0.1;

export type OutlookAutoSyncTrigger = 'interval' | 'focus';

/** Payload of the `outlook:sync:progress` renderer event (snake_case). */
export type OutlookSyncProgressEvent =
  | { phase: 'started'; trigger: OutlookAutoSyncTrigger }
  | {
      phase: 'finished';
      trigger: OutlookAutoSyncTrigger;
      status: 'completed' | 'skipped' | 'failed';
      reason?: OutlookSyncSkipReason;
    };

/** The slice of `OutlookSyncRunner` the scheduler drives. */
export interface OutlookAutoSyncRunner {
  runNow(): Promise<ServiceResult<OutlookSyncData>>;
  getStatus(): Promise<ServiceResult<OutlookSyncStatusData>>;
}

export interface OutlookAutoSyncDeps {
  runner: OutlookAutoSyncRunner;
  settings: PluginSettingsAccessor | null;
  emitProgress: (event: OutlookSyncProgressEvent) => Promise<void> | void;
  /** Host focus source; returns its unsubscribe. */
  onWindowFocus: (callback: () => void) => () => void;
}

export interface OutlookAutoSyncOptions {
  intervalMs?: number;
  focusDebounceMs?: number;
  focusMinAgeMs?: number;
  /** Test seams. */
  random?: () => number;
  now?: () => number;
}

/** Default-on: only an explicit false (string or boolean) disables. */
export function isOutlookAutoSyncEnabled(value: unknown): boolean {
  return value !== 'false' && value !== false;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class OutlookAutoSyncScheduler {
  private readonly intervalMs: number;
  private readonly focusDebounceMs: number;
  private readonly focusMinAgeMs: number;
  private readonly random: () => number;
  private readonly now: () => number;

  private firstTick: ReturnType<typeof setTimeout> | null = null;
  private interval: ReturnType<typeof setInterval> | null = null;
  private focusDebounce: ReturnType<typeof setTimeout> | null = null;
  private unsubscribeFocus: (() => void) | null = null;
  /** A scheduler-triggered run in flight (manual runs are the runner's). */
  private triggering: Promise<void> | null = null;

  constructor(
    private readonly deps: OutlookAutoSyncDeps,
    options: OutlookAutoSyncOptions = {}
  ) {
    this.intervalMs = options.intervalMs ?? OUTLOOK_AUTO_SYNC_INTERVAL_MS;
    this.focusDebounceMs = options.focusDebounceMs ?? OUTLOOK_FOCUS_DEBOUNCE_MS;
    this.focusMinAgeMs = options.focusMinAgeMs ?? OUTLOOK_FOCUS_MIN_AGE_MS;
    this.random = options.random ?? Math.random;
    this.now = options.now ?? Date.now;
  }

  /** Arm the interval and subscribe to focus; a no-op when running. */
  start(): void {
    if (this.isRunning()) return;
    // ±10% on the first tick only; later ticks keep the plain interval.
    const jitter = (this.random() * 2 - 1) * INITIAL_JITTER_RATIO;
    const firstDelay = Math.max(0, Math.round(this.intervalMs * (1 + jitter)));
    this.firstTick = setTimeout(() => {
      this.firstTick = null;
      this.interval = setInterval(() => {
        void this.trigger('interval');
      }, this.intervalMs);
      void this.trigger('interval');
    }, firstDelay);
    this.unsubscribeFocus = this.deps.onWindowFocus(() => this.onFocus());
    logger.info('Outlook auto-sync scheduler started');
  }

  /** Clear every timer and release the focus subscription. Idempotent. */
  stop(): void {
    const wasRunning = this.isRunning();
    if (this.firstTick) clearTimeout(this.firstTick);
    if (this.interval) clearInterval(this.interval);
    if (this.focusDebounce) clearTimeout(this.focusDebounce);
    this.firstTick = null;
    this.interval = null;
    this.focusDebounce = null;
    const unsubscribe = this.unsubscribeFocus;
    this.unsubscribeFocus = null;
    unsubscribe?.();
    if (wasRunning) logger.info('Outlook auto-sync scheduler stopped');
  }

  isRunning(): boolean {
    return (
      this.firstTick !== null ||
      this.interval !== null ||
      this.unsubscribeFocus !== null
    );
  }

  private onFocus(): void {
    if (!this.isRunning()) return;
    if (this.focusDebounce) clearTimeout(this.focusDebounce);
    this.focusDebounce = setTimeout(() => {
      this.focusDebounce = null;
      void this.trigger('focus');
    }, this.focusDebounceMs);
  }

  /** One trigger; a scheduler run already in flight is joined. */
  private trigger(kind: OutlookAutoSyncTrigger): Promise<void> {
    if (this.triggering) return this.triggering;
    const run = this.runTrigger(kind).finally(() => {
      this.triggering = null;
    });
    this.triggering = run;
    return run;
  }

  private async runTrigger(kind: OutlookAutoSyncTrigger): Promise<void> {
    let started = false;
    let finished = false;
    try {
      if (!(await this.isEnabled())) {
        logger.debug('Outlook auto-sync off, trigger skipped', {
          trigger: kind,
        });
        return;
      }
      if (kind === 'focus' && (await this.completedRecently())) {
        logger.debug('Outlook focus sync skipped: synced recently');
        return;
      }
      await this.emit({ phase: 'started', trigger: kind });
      started = true;
      const result = await this.deps.runner.runNow();
      finished = true;
      await this.emit(this.finishedEvent(kind, result));
    } catch (error) {
      logger.warn('Outlook auto-sync trigger failed', {
        trigger: kind,
        error: describeError(error),
      });
      // Never leave the renderer showing a run that will not finish.
      if (started && !finished) {
        await this.emit({ phase: 'finished', trigger: kind, status: 'failed' });
      }
    }
  }

  private finishedEvent(
    kind: OutlookAutoSyncTrigger,
    result: ServiceResult<OutlookSyncData>
  ): OutlookSyncProgressEvent {
    const data = result.success ? result.data : undefined;
    if (!data) {
      logger.warn('Outlook background sync failed', {
        trigger: kind,
        error: result.error,
      });
      return { phase: 'finished', trigger: kind, status: 'failed' };
    }
    if (data.status === 'skipped') {
      logger.debug('Outlook background sync skipped', {
        trigger: kind,
        reason: data.reason,
      });
      return {
        phase: 'finished',
        trigger: kind,
        status: 'skipped',
        reason: data.reason,
      };
    }
    return { phase: 'finished', trigger: kind, status: 'completed' };
  }

  private async isEnabled(): Promise<boolean> {
    const settings = this.deps.settings;
    if (!settings) return true;
    try {
      return isOutlookAutoSyncEnabled(
        await settings.get(OUTLOOK_AUTO_SYNC_KEY)
      );
    } catch (error) {
      // Unknown is not "on": never run while the user may have opted out.
      logger.warn('Outlook auto-sync setting unreadable, trigger skipped', {
        error: describeError(error),
      });
      return false;
    }
  }

  /** True when the last completed run is under `focusMinAgeMs` old. */
  private async completedRecently(): Promise<boolean> {
    const status = await this.deps.runner.getStatus();
    const last = status.success ? status.data?.last_completed_at : null;
    if (!last) return false;
    const completedAt = Date.parse(last);
    if (Number.isNaN(completedAt)) return false;
    // A future timestamp (clock skew) is not "recent": never suppress on it.
    const age = this.now() - completedAt;
    return age >= 0 && age < this.focusMinAgeMs;
  }

  /** Progress is best-effort: a failed send never fails the run. */
  private async emit(event: OutlookSyncProgressEvent): Promise<void> {
    try {
      await this.deps.emitProgress(event);
    } catch (error) {
      logger.warn('Failed to send Outlook sync progress', {
        error: describeError(error),
      });
    }
  }
}
