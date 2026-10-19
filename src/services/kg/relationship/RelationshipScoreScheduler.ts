// SPDX-License-Identifier: EUPL-1.2
import { logger } from '../../../utils/logger';
import type { RecomputePageResult } from './RelationshipScoreService';

const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;

export interface ScoreSchedulerDeps {
  service: {
    recomputePage(opts: {
      after_id: string | null;
      limit: number;
    }): RecomputePageResult;
    recompute(contactId: string): unknown;
  };
  repository: { latestComputedAt(): number | null };
  /** Subscribe to "a contact_interactions row was inserted for <id>". */
  subscribe(listener: (contactId: string) => void): () => void;
  now(): number;
}

export interface ScoreSchedulerOptions {
  /** Contacts per tick of the full pass. */
  batch_size?: number;
  /** Per-contact debounce after an interaction insert. */
  debounce_ms?: number;
  /** Delay of the catch-up pass after boot when the last pass is stale. */
  boot_delay_ms?: number;
  /** Local hour of the nightly pass. */
  nightly_hour?: number;
  /** A pass older than this is stale at boot. */
  stale_after_ms?: number;
  /** Pause between ticks so the single writer is never held for a whole pass. */
  yield_ms?: number;
}

/** Delay from `nowMs` to the next local `hour`:00 (strictly in the future). */
export function msUntilNextLocalHour(nowMs: number, hour: number): number {
  const next = new Date(nowMs);
  next.setHours(hour, 0, 0, 0);
  if (next.getTime() <= nowMs) next.setDate(next.getDate() + 1);
  return next.getTime() - nowMs;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Story 11.2 / AD-19: a domain scheduler for the relationship score, not a
 * generic job table. A nightly full pass (~03:00 local, or 10 minutes after
 * boot when the last pass is more than 24 h old) plus a per-contact recompute
 * debounced by 30 s after a `contact_interactions` insert. The full pass works
 * in keyset batches of 500 and yields between ticks (in the spirit of AD-14).
 */
export class RelationshipScoreScheduler {
  readonly name = 'RelationshipScoreScheduler';
  private readonly batchSize: number;
  private readonly debounceMs: number;
  private readonly bootDelayMs: number;
  private readonly nightlyHour: number;
  private readonly staleAfterMs: number;
  private readonly yieldMs: number;

  private passTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly debounce = new Map<string, ReturnType<typeof setTimeout>>();
  private unsubscribe: (() => void) | null = null;
  private running = false;
  private passInFlight = false;

  constructor(
    private readonly deps: ScoreSchedulerDeps,
    options: ScoreSchedulerOptions = {}
  ) {
    this.batchSize = options.batch_size ?? 500;
    this.debounceMs = options.debounce_ms ?? 30_000;
    this.bootDelayMs = options.boot_delay_ms ?? 10 * MIN_MS;
    this.nightlyHour = options.nightly_hour ?? 3;
    this.staleAfterMs = options.stale_after_ms ?? 24 * HOUR_MS;
    this.yieldMs = options.yield_ms ?? 25;
  }

  /** Synchronous; the promise keeps the AD-19 scheduler start contract. */
  start(): Promise<void> {
    if (this.running) return Promise.resolve();
    this.running = true;
    this.unsubscribe = this.deps.subscribe((id) => this.onInteraction(id));

    const last = this.deps.repository.latestComputedAt();
    const stale = last === null || this.deps.now() - last > this.staleAfterMs;
    this.schedulePass(stale ? this.bootDelayMs : this.nightlyDelay());
    logger.info('RelationshipScoreScheduler started');
    return Promise.resolve();
  }

  stop(): void {
    this.running = false;
    if (this.passTimer) clearTimeout(this.passTimer);
    this.passTimer = null;
    for (const t of this.debounce.values()) clearTimeout(t);
    this.debounce.clear();
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  isRunning(): boolean {
    return this.running;
  }

  private nightlyDelay(): number {
    return msUntilNextLocalHour(this.deps.now(), this.nightlyHour);
  }

  private schedulePass(delayMs: number): void {
    if (this.passTimer) clearTimeout(this.passTimer);
    this.passTimer = setTimeout(() => {
      void this.runFullPass();
    }, delayMs);
  }

  private onInteraction(contactId: string): void {
    if (!this.running) return;
    const existing = this.debounce.get(contactId);
    if (existing) clearTimeout(existing);
    this.debounce.set(
      contactId,
      setTimeout(() => {
        this.debounce.delete(contactId);
        try {
          this.deps.service.recompute(contactId);
        } catch (error) {
          logger.error('RelationshipScoreScheduler recompute failed', {
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }, this.debounceMs)
    );
  }

  private async runFullPass(): Promise<void> {
    if (this.passInFlight || !this.running) return;
    this.passInFlight = true;
    try {
      let afterId: string | null = null;
      for (;;) {
        const page = this.deps.service.recomputePage({
          after_id: afterId,
          limit: this.batchSize,
        });
        if (page.processed < this.batchSize || page.last_id === null) break;
        afterId = page.last_id;
        await sleep(this.yieldMs);
        if (!this.running) return;
      }
    } catch (error) {
      logger.error('RelationshipScoreScheduler pass failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      this.passInFlight = false;
      if (this.running) this.schedulePass(this.nightlyDelay());
    }
  }
}
