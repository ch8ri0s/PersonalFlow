// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail's share of the host's single loopback slot (mirrors Outlook's
 * `OutlookLoopbackSlot`).
 *
 * `OAuthRedirectHandler` runs ONE loopback server for every OAuth flow (Gmail,
 * Outlook, …) and `stopLoopbackServer()` stops whichever is running. A Gmail
 * attempt may only stop a server it started itself and that can still be
 * running: the host auto-stops every server after
 * `LOOPBACK_SERVER_TIMEOUT_MS`, after which another flow may hold the slot.
 * So this records which attempt (by OAuth `state`) last started the server,
 * its redirect URI, and when, on a monotonic clock like the host's
 * `setTimeout` auto-stop — wall time jumps across a laptop sleep while those
 * timers do not. The redirect URI (dynamic port) is checked against the
 * host's running server too, so a server another flow started after ours
 * stopped is never mistaken for ours.
 */
import { logger } from '../../../../utils/logger.js';
import {
  LOOPBACK_BUSY_MESSAGE,
  LOOPBACK_SERVER_TIMEOUT_MS,
} from '../../../../shared/oauthLoopback';

/** The two host calls the slot drives. */
export interface GmailLoopbackHost {
  startLoopbackServer(config: {
    port: number;
    host: '127.0.0.1';
  }): Promise<string>;
  stopLoopbackServer(): void;
  /** The running server's redirect URI, or null when none is running. */
  getCurrentLoopbackRedirectUri?(): string | null;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class GmailLoopbackSlot {
  /** The attempt that last started the server; null once known stopped. */
  private owner: {
    state: string;
    startedAt: number;
    redirectUri: string;
  } | null = null;

  constructor(
    private readonly host: GmailLoopbackHost,
    private readonly now: () => number = () => performance.now()
  ) {}

  /**
   * Start the host loopback server for `state`. When the slot is busy with a
   * server an earlier Gmail attempt still holds (its browser tab was left
   * unanswered), `releaseStale(previousState)` drops that attempt, its server
   * is stopped and the start is retried once — instead of locking the user
   * out until the host's auto-stop. A slot held by another flow is left
   * untouched and the busy error propagates.
   */
  async acquire(
    state: string,
    releaseStale: (staleState: string) => void
  ): Promise<string> {
    const config = { port: 0, host: '127.0.0.1' as const };
    try {
      return this.markStarted(
        state,
        await this.host.startLoopbackServer(config)
      );
    } catch (error) {
      const stale = this.owner?.state;
      if (
        !describeError(error).includes(LOOPBACK_BUSY_MESSAGE) ||
        stale === undefined ||
        !this.holds(stale)
      ) {
        throw error;
      }
      logger.info('Releasing a stale Gmail OAuth attempt before retrying');
      releaseStale(stale);
      this.release(stale);
      return this.markStarted(
        state,
        await this.host.startLoopbackServer(config)
      );
    }
  }

  /**
   * True only while the running server can still be the one `state` started:
   * it was the last Gmail start, the host's auto-stop has not fired yet, and
   * the host's running server still answers on the URI it was started on.
   */
  holds(state: string): boolean {
    const owner = this.owner;
    if (
      owner?.state !== state ||
      this.now() - owner.startedAt >= LOOPBACK_SERVER_TIMEOUT_MS
    ) {
      return false;
    }
    const running = this.host.getCurrentLoopbackRedirectUri?.();
    return running === undefined || running === owner.redirectUri;
  }

  /**
   * Stop the server only when `state` still holds it. Returns whether it was
   * stopped. Never throws: a failed stop is logged.
   */
  release(state: string): boolean {
    if (!this.holds(state)) return false;
    this.owner = null;
    try {
      this.host.stopLoopbackServer();
    } catch (error) {
      logger.warn('Failed to stop the Gmail loopback server', {
        error: describeError(error),
      });
    }
    return true;
  }

  /**
   * Forget `state`'s ownership without stopping anything — the host stopped
   * the server itself (after a successful callback, or at its auto-stop).
   */
  forget(state: string): void {
    if (this.owner?.state === state) this.owner = null;
  }

  private markStarted(state: string, redirectUri: string): string {
    this.owner = { state, startedAt: this.now(), redirectUri };
    return redirectUri;
  }
}
