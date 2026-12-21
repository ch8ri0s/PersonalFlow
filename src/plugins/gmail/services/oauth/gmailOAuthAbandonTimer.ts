// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * DW-277 — end a Gmail loopback attempt whose callback never came.
 *
 * A closed Google tab never calls back. The host auto-stops the loopback
 * server after {@link LOOPBACK_SERVER_TIMEOUT_MS} but keeps the callback and
 * settles nothing, so the Integration would stay `pending` forever. Each
 * attempt gets one timer at the same mark; every other ending (callback,
 * Disconnect, a newer attempt, a failed start, plugin unload) clears it.
 */
import { logger } from '../../../../utils/logger.js';
import { LOOPBACK_SERVER_TIMEOUT_MS } from '../../../../shared/oauthLoopback';
import {
  GMAIL_OAUTH_TIMEOUT_CODE,
  GMAIL_OAUTH_TIMEOUT_ERROR,
} from '../../../../shared/ipcChannelAllowlist';
import type { GmailOAuthEvents } from './gmailOAuthEvents';
import {
  releaseFailedAttempt,
  type GmailGrantSafety,
  type GmailLoopbackAttempt,
} from './gmailOAuthGrantSafety';

export interface GmailAttemptTimeoutDeps {
  safety: GmailGrantSafety;
  events: GmailOAuthEvents;
}

interface PendingAttempt {
  timer: ReturnType<typeof setTimeout>;
  attempt: GmailLoopbackAttempt;
}

function shortId(id: string): string {
  return id.substring(0, 8) + '...';
}

/** `state` → abandon timer. Timers are `unref`'d: they never keep the app alive. */
export class GmailOAuthAbandonTimers {
  private readonly pending = new Map<string, PendingAttempt>();

  /** @param deps read when a timer fires, so it sees the current state. */
  constructor(private readonly deps: () => GmailAttemptTimeoutDeps) {}

  /** Arm the attempt's timer: at the mark, {@link endTimedOutAttempt}, once. */
  arm(attempt: GmailLoopbackAttempt): void {
    this.clear(attempt.state);
    const timer = setTimeout(() => {
      this.pending.delete(attempt.state);
      endTimedOutAttempt(this.deps(), attempt).catch((error: unknown) => {
        logger.error('Gmail OAuth timeout cleanup failed', {
          integration_id: shortId(attempt.integrationId),
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }, LOOPBACK_SERVER_TIMEOUT_MS);
    timer.unref?.();
    this.pending.set(attempt.state, { timer, attempt });
  }

  /** The still-pending attempt for `state`, if its timer is armed. */
  attemptFor(state: string): GmailLoopbackAttempt | undefined {
    return this.pending.get(state)?.attempt;
  }

  /** Cancel the timer for `state`. No-op when none is pending. */
  clear(state: string): void {
    const entry = this.pending.get(state);
    if (entry) clearTimeout(entry.timer);
    this.pending.delete(state);
  }

  /** Cancel every pending timer (plugin unload). */
  clearAll(): void {
    for (const state of [...this.pending.keys()]) this.clear(state);
  }
}

/**
 * Release the attempt (the entity settles only while it is still live) and,
 * only if it was still live, emit the failure the renderer already handles,
 * with code {@link GMAIL_OAUTH_TIMEOUT_CODE}. The host already stopped its
 * loopback server at the same mark, so the server is left alone.
 */
export async function endTimedOutAttempt(
  deps: GmailAttemptTimeoutDeps,
  attempt: GmailLoopbackAttempt
): Promise<void> {
  logger.info('Gmail OAuth attempt abandoned (no callback)', {
    integration_id: shortId(attempt.integrationId),
  });
  const stillLive = await releaseFailedAttempt(deps.safety, attempt);
  if (!stillLive) return;
  deps.events.emitFailed({
    integration_id: attempt.integrationId,
    oauth_state: attempt.state,
    error: GMAIL_OAUTH_TIMEOUT_ERROR,
    code: GMAIL_OAUTH_TIMEOUT_CODE,
  });
}
