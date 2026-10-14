// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Outlook's share of the host's single loopback slot — Story 54.1.
 *
 * The host (`ctx.oauth`) runs ONE loopback server for every OAuth flow
 * (Gmail, Outlook, …) and `stopLoopbackServer()` stops whichever is running.
 * Outlook may only stop a server it started itself and that can still be
 * running, so this tracks when Outlook last started one. The host auto-stops
 * every server after `LOOPBACK_SERVER_TIMEOUT_MS` (the shared default, pinned
 * by the host test), so that is the ownership window. Ownership is judged on a
 * monotonic clock, like the host's `setTimeout`-based auto-stop.
 */
import { logger } from '../../../../utils/logger';
import {
  LOOPBACK_BUSY_MESSAGE,
  LOOPBACK_SERVER_TIMEOUT_MS,
} from '../../../../shared/oauthLoopback';
import type { PluginContext } from '../../../core/types';

/**
 * Monotonic ms — the clock the host's `setTimeout` auto-stop and the abandon
 * timers run on. Wall time (`Date.now`) jumps across a laptop sleep or a
 * clock change while those timers do not, so it would misjudge whether a
 * busy loopback slot (or a live attempt) is still ours.
 */
export function monotonicNow(): number {
  return performance.now();
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class OutlookLoopbackSlot {
  /** When Outlook last started the loopback; null once it is known stopped. */
  private startedAt: number | null = null;

  /**
   * @param hasLiveAttempt True while one of Outlook's own attempts is live —
   *   a successful start retires every earlier one, so a live attempt means
   *   the running server is the one Outlook started last.
   */
  constructor(
    private readonly oauth: PluginContext['oauth'],
    private readonly hasLiveAttempt: () => boolean
  ) {}

  /**
   * Start the host loopback server. When the single slot is busy AND Outlook
   * still owns it (see `holds`), the busy server is a stale attempt's (a
   * browser tab closed without answering): `releaseStale` abandons it, the
   * server it started is stopped, and the start is retried once — instead of
   * locking the user out until the host's auto-stop. Any other busy slot
   * belongs to another flow and is left untouched (the busy error
   * propagates).
   */
  async acquire(releaseStale: () => void): Promise<string> {
    const config = { port: 0, host: '127.0.0.1' };
    try {
      return this.markStarted(await this.oauth.startLoopbackServer(config));
    } catch (error) {
      if (
        !describeError(error).includes(LOOPBACK_BUSY_MESSAGE) ||
        !this.holds()
      ) {
        throw error;
      }
      logger.info('Releasing a stale Outlook OAuth attempt before retrying');
      releaseStale();
      this.stop();
      return this.markStarted(await this.oauth.startLoopbackServer(config));
    }
  }

  /**
   * True only while the running server can still be the one Outlook started:
   * a live attempt exists AND the requested auto-stop has not fired yet.
   * After that another flow may hold the slot.
   */
  holds(): boolean {
    return (
      this.startedAt !== null &&
      monotonicNow() - this.startedAt < LOOPBACK_SERVER_TIMEOUT_MS &&
      this.hasLiveAttempt()
    );
  }

  /** Stop a server Outlook started, and forget that it did. */
  stop(): void {
    this.startedAt = null;
    this.oauth.stopLoopbackServer();
  }

  /** `stop`, logging instead of throwing. */
  stopQuietly(): void {
    try {
      this.stop();
    } catch (error) {
      logger.warn('Failed to stop the Outlook loopback server', {
        error: describeError(error),
      });
    }
  }

  /** The host stops the server itself right after a successful callback. */
  markStoppedByHost(): void {
    this.startedAt = null;
  }

  private markStarted(redirectUri: string): string {
    this.startedAt = monotonicNow();
    return redirectUri;
  }
}
