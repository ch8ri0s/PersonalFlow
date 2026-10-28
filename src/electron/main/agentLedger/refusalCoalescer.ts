// SPDX-License-Identifier: EUPL-1.2
/**
 * Coalesces refusal audits per `(host, reason)` within one window (Story
 * 70.1; security spec §0.11 items 6 and 7): the first refusal in a window is
 * recorded at once; repeats inside the window are counted, and that count is
 * emitted as one summary when the window ends (or on {@link flushAll}, which
 * the ledger calls on stop), so a burst that stops is never lost.
 */

/** One 10 s window for every refusal reason. */
export const REFUSAL_COALESCE_WINDOW_MS = 10_000;

/** A count of refusals folded into one record. */
export interface RefusalSummary {
  host: string | null;
  reason: string;
  suppressed: number;
}

/** Schedules `run` after `ms`; returns a cancel function. */
export type CoalescerScheduler = (run: () => void, ms: number) => () => void;

const defaultScheduler: CoalescerScheduler = (run, ms) => {
  const timer = setTimeout(run, ms);
  timer.unref?.();
  return () => clearTimeout(timer);
};

interface WindowState {
  host: string | null;
  reason: string;
  opened_at: number;
  suppressed: number;
  cancel: (() => void) | null;
}

export interface RefusalCoalescerOptions {
  /** Receives each summary of suppressed refusals. */
  onSummary: (summary: RefusalSummary) => void;
  now?: () => number;
  windowMs?: number;
  schedule?: CoalescerScheduler;
}

export class RefusalCoalescer {
  private readonly windows = new Map<string, WindowState>();
  private readonly now: () => number;
  private readonly windowMs: number;
  private readonly schedule: CoalescerScheduler;

  constructor(private readonly options: RefusalCoalescerOptions) {
    this.now = options.now ?? Date.now;
    this.windowMs = options.windowMs ?? REFUSAL_COALESCE_WINDOW_MS;
    this.schedule = options.schedule ?? defaultScheduler;
  }

  /** True when a refusal for `(host, reason)` should be written now. */
  admit(host: string | null, reason: string): boolean {
    const key = `${host ?? '-'}|${reason}`;
    const at = this.now();
    const current = this.windows.get(key);
    if (current && at - current.opened_at < this.windowMs) {
      current.suppressed += 1;
      current.cancel ??= this.schedule(
        () => this.close(key),
        current.opened_at + this.windowMs - at
      );
      return false;
    }
    if (current) this.close(key);
    this.windows.set(key, {
      host,
      reason,
      opened_at: at,
      suppressed: 0,
      cancel: null,
    });
    return true;
  }

  /** Emits every pending summary now (ledger stop). */
  flushAll(): void {
    for (const key of [...this.windows.keys()]) this.close(key);
  }

  private close(key: string): void {
    const state = this.windows.get(key);
    if (!state) return;
    this.windows.delete(key);
    state.cancel?.();
    if (state.suppressed > 0) {
      this.options.onSummary({
        host: state.host,
        reason: state.reason,
        suppressed: state.suppressed,
      });
    }
  }
}
