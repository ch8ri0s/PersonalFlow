// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Single-flight engine-run coordination for the Apple sync stack (Story 53.7,
 * AC1/AC4).
 *
 * Three signal sources want to run the engine: the KG-edit tap (AC1), the
 * live change-history watch (AC4), and the poll fallback
 * (`AppleContactsAutoSyncScheduler`). They must share ONE run at a time — a
 * signal that arrives mid-run schedules exactly one trailing re-run rather
 * than starting a concurrent, overlapping `SyncEngine.run` (which would race
 * the same `sync_status` rows).
 *
 *  - {@link AppleSyncRunner} owns the single-flight + trailing-re-run guarantee.
 *    The poll path calls `runOnce()` directly (immediate); the watch/tap path
 *    goes through the debounced trigger. Both share the same runner instance,
 *    so all three sources are mutually exclusive.
 *  - {@link AppleSyncTrigger} debounces bursty signals (rapid watch pings, a
 *    flurry of KG edits) into a single run within the debounce window.
 *
 * No wall-clock decision anywhere — the debounce timer is UI-responsiveness
 * only, never a sync-decision input (NFR-AR3).
 *
 * @module plugins/apple-contacts/sync/AppleSyncTrigger
 */

/** Default debounce window for coalescing watch pings / KG edits into one run. */
export const DEFAULT_APPLE_SYNC_DEBOUNCE_MS = 750;

/**
 * Serializes engine runs: at most one `doRun()` in flight; callers that arrive
 * while a run is active are coalesced onto that in-flight promise AND flag a
 * single trailing re-run so no signal is lost. `doRun` must resolve (it should
 * swallow its own errors) — a rejection propagates to every coalesced caller.
 */
export class AppleSyncRunner<T = void> {
  private inFlight: Promise<T> | null = null;
  private trailing = false;

  constructor(private readonly doRun: () => Promise<T>) {}

  /** True while a run (including any trailing re-run) is active. */
  isRunning(): boolean {
    return this.inFlight !== null;
  }

  async runOnce(): Promise<T> {
    if (this.inFlight) {
      // A run is active: coalesce onto it and request exactly one re-run.
      this.trailing = true;
      return this.inFlight;
    }

    const exec = async (): Promise<T> => {
      let result = await this.doRun();
      // Drain trailing signals raised DURING the run. Signals raised during a
      // trailing pass loop once more; a burst that all lands during the first
      // run collapses to a single trailing pass ("1 run + <=1 trailing").
      while (this.trailing) {
        this.trailing = false;
        result = await this.doRun();
      }
      return result;
    };

    this.inFlight = exec();
    try {
      return await this.inFlight;
    } finally {
      this.inFlight = null;
      this.trailing = false;
    }
  }
}

/** Injectable timer seam so unit tests drive the debounce deterministically. */
export interface AppleSyncTriggerTimers {
  set: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clear: (handle: ReturnType<typeof setTimeout>) => void;
}

const DEFAULT_TIMERS: AppleSyncTriggerTimers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle),
};

/**
 * Debounces {@link notify} calls into a single {@link AppleSyncRunner.runOnce}
 * once the window elapses. Each `notify()` resets the window, so a burst of
 * signals produces one run (plus at most one trailing re-run if a further
 * signal lands while that run executes — handled by the shared runner).
 */
export class AppleSyncTrigger {
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly runner: AppleSyncRunner<unknown>,
    private readonly debounceMs: number = DEFAULT_APPLE_SYNC_DEBOUNCE_MS,
    private readonly timers: AppleSyncTriggerTimers = DEFAULT_TIMERS
  ) {}

  /** Request a debounced engine run. Coalesces with any pending window. */
  notify(): void {
    if (this.timer) this.timers.clear(this.timer);
    this.timer = this.timers.set(() => {
      this.timer = null;
      void this.runner.runOnce();
    }, this.debounceMs);
  }

  /** Cancel any pending debounced run (plugin unload/rollback). */
  dispose(): void {
    if (this.timer) {
      this.timers.clear(this.timer);
      this.timer = null;
    }
  }
}
