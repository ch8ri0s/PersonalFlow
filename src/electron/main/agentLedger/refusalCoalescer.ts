// SPDX-License-Identifier: EUPL-1.2
/**
 * Coalesces refusal audits per `(host, reason)` within one window (Story
 * 70.1; security spec §0.11 items 6 and 7): the first refusal in a window is
 * recorded at once; repeats inside the window are counted, and that count is
 * emitted as one summary when the window ends (or on {@link flushAll}, which
 * the ledger calls on stop), so a burst that stops is never lost.
 *
 * The window depends on the reason (Story 71.8): the limiter's reasons
 * (`RATE_LIMITED`, `session_ceiling`) coalesce over 60 s, so a hit is audited
 * at most once per minute per `(host, reason)`; every other reason over 10 s.
 */
import { AGENT_LIMITER_AUDIT_WINDOW_MS } from '../agentDispatcher/agentRateLimits';

/** The default window, for every reason without one of its own. */
export const REFUSAL_COALESCE_WINDOW_MS = 10_000;

/** Reasons with a window of their own (Story 71.8: the limiter's hits). */
export const REFUSAL_COALESCE_WINDOWS_BY_REASON: ReadonlyMap<string, number> =
  new Map([
    ['RATE_LIMITED', AGENT_LIMITER_AUDIT_WINDOW_MS],
    ['session_ceiling', AGENT_LIMITER_AUDIT_WINDOW_MS],
  ]);

/** The coalescing window of one refusal reason. */
export function refusalCoalesceWindowMs(reason: string): number {
  return (
    REFUSAL_COALESCE_WINDOWS_BY_REASON.get(reason) ?? REFUSAL_COALESCE_WINDOW_MS
  );
}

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
  window_ms: number;
  suppressed: number;
  cancel: (() => void) | null;
}

export interface RefusalCoalescerOptions {
  /** Receives each summary of suppressed refusals. */
  onSummary: (summary: RefusalSummary) => void;
  now?: () => number;
  /**
   * One window for every reason, or a window per reason. Defaults to
   * {@link refusalCoalesceWindowMs}.
   */
  windowMs?: number | ((reason: string) => number);
  schedule?: CoalescerScheduler;
}

export class RefusalCoalescer {
  private readonly windows = new Map<string, WindowState>();
  private readonly now: () => number;
  private readonly windowMs: (reason: string) => number;
  private readonly schedule: CoalescerScheduler;

  constructor(private readonly options: RefusalCoalescerOptions) {
    this.now = options.now ?? Date.now;
    const { windowMs } = options;
    this.windowMs =
      typeof windowMs === 'number'
        ? () => windowMs
        : (windowMs ?? refusalCoalesceWindowMs);
    this.schedule = options.schedule ?? defaultScheduler;
  }

  /** True when a refusal for `(host, reason)` should be written now. */
  admit(host: string | null, reason: string): boolean {
    const key = `${host ?? '-'}|${reason}`;
    const at = this.now();
    const current = this.windows.get(key);
    if (current && at - current.opened_at < current.window_ms) {
      current.suppressed += 1;
      current.cancel ??= this.schedule(
        () => this.close(key),
        current.opened_at + current.window_ms - at
      );
      return false;
    }
    if (current) this.close(key);
    this.windows.set(key, {
      host,
      reason,
      opened_at: at,
      window_ms: this.windowMs(reason),
      suppressed: 0,
      cancel: null,
    });
    return true;
  }

  /** Emits every pending summary now (ledger stop). */
  flushAll(): void {
    for (const key of this.windows.keys()) this.close(key);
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
