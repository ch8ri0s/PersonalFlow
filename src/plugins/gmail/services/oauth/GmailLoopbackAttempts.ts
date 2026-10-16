// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * The loopback half of a Gmail OAuth attempt — extracted from
 * {@link GmailOAuthService} (mirrors Outlook's `onLoopbackCallback` and
 * abandon timers).
 *
 * Owns, per attempt (keyed by OAuth `state`): the host loopback server it
 * starts (through {@link GmailLoopbackSlot}, so an attempt only ever stops a
 * server it still holds), the callback it registers, and an abandon timer at
 * the server's auto-stop deadline. Every way an attempt can end without a
 * grant — a denial, a failed exchange, a throw anywhere in the callback, no
 * callback at all (`TIMEOUT`), a newer attempt replacing it — releases the
 * attempt and emits exactly the failure the renderer needs. A failure of an
 * attempt that is no longer live (Disconnect cancelled it, a newer attempt
 * replaced it) is emitted `stale`, so the renderer skips the toast.
 */
import { logger } from '../../../../utils/logger.js';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type {
  OAuthCallbackData,
  OAuthCallbackHandler,
} from '../../../../electron/oauth/OAuthRedirectHandler.js';
import {
  LOOPBACK_SERVER_TIMEOUT_MS,
  OAUTH_TIMEOUT_CODE,
} from '../../../../shared/oauthLoopback';
import { GmailLoopbackSlot, type GmailLoopbackHost } from './GmailLoopbackSlot';
import type { GmailOAuthEvents } from './gmailOAuthEvents';
import {
  releaseFailedAttempt,
  type GmailGrantSafety,
  type GmailLoopbackAttempt,
} from './gmailOAuthGrantSafety';

/** A loopback attempt with no callback before the host's auto-stop. */
const GMAIL_OAUTH_TIMEOUT_MESSAGE =
  'Gmail authorization timed out before Google answered';

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface GmailLoopbackAttemptsDeps {
  redirectHandler: GmailLoopbackHost & {
    registerCallback(state: string, handler: OAuthCallbackHandler): void;
    unregisterCallback(state: string): void;
  };
  events: GmailOAuthEvents;
  grantSafety: () => GmailGrantSafety;
  /** The service's consent-gated code exchange (`handleCallback`). */
  handleCallback: (
    code: string,
    state: string
  ) => Promise<ServiceResult<{ email: string; integration_id: string }>>;
}

type Failure = { error: string; code?: string | number };

export class GmailLoopbackAttempts {
  private readonly slot: GmailLoopbackSlot;
  private readonly abandonTimers = new Map<
    string,
    { timer: ReturnType<typeof setTimeout>; attempt: GmailLoopbackAttempt }
  >();

  constructor(private readonly deps: GmailLoopbackAttemptsDeps) {
    this.slot = new GmailLoopbackSlot(deps.redirectHandler);
  }

  /**
   * Start the loopback server for `attempt` (a busy slot still held by an
   * earlier Gmail attempt is released and retried), register its callback
   * and its abandon timer. Returns the redirect URI.
   */
  async open(attempt: GmailLoopbackAttempt): Promise<string> {
    const redirectUri = await this.slot.acquire(attempt.state, (staleState) =>
      this.dropStale(staleState)
    );
    this.deps.redirectHandler.registerCallback(attempt.state, (data) =>
      this.onCallback(attempt, data)
    );
    this.scheduleAbandon(attempt);
    return redirectUri;
  }

  /**
   * Undo {@link open} for a start that failed afterwards: the abandon timer is
   * cleared and the server stopped only if this attempt still holds it — a
   * busy slot belongs to another flow's in-flight sign-in.
   */
  closeFailedStart(state: string): void {
    this.clearAbandonTimer(state);
    this.slot.release(state);
  }

  /**
   * Disconnect: drop this integration's abandon timers (no `TIMEOUT` later)
   * and stop a loopback server one of its attempts still holds, so another
   * flow (Outlook) is not locked out until the host's auto-stop.
   */
  cancelFor(integrationId: string): void {
    for (const [state, entry] of this.abandonTimers) {
      if (entry.attempt.integrationId === integrationId) {
        this.clearAbandonTimer(state);
        this.slot.release(state);
      }
    }
  }

  /**
   * Plugin unload: clear every abandon timer (none may write status or emit
   * `TIMEOUT` after unload) and stop any loopback server an attempt holds.
   */
  cancelAll(): void {
    for (const state of [...this.abandonTimers.keys()]) {
      this.clearAbandonTimer(state);
      this.slot.release(state);
    }
  }

  /**
   * The registered loopback callback. A denial or failure throws so the host
   * serves its "Authorization Failed" page; the host then keeps the callback
   * and server, so they are released here first. The callback is unregistered
   * before any await: a duplicate GET (reload, re-send) must be answered as
   * an invalid state rather than race this exchange. The whole body runs
   * inside the failure path, so a throw anywhere (a consent gate that rejects,
   * a store error) still releases the attempt and signals the renderer
   * instead of leaving the Integration `pending`.
   */
  private async onCallback(
    attempt: GmailLoopbackAttempt,
    data: OAuthCallbackData
  ): Promise<void> {
    let failure: Failure;
    try {
      this.deps.redirectHandler.unregisterCallback(attempt.state);
      this.clearAbandonTimer(attempt.state);
      if (data.error || !data.code) {
        const reason = data.error ?? 'missing_code';
        logger.warn('Gmail OAuth was not granted', {
          error: reason,
          description: data.error_description,
        });
        failure = {
          error: `Gmail authorization was not completed (${reason})`,
        };
      } else {
        const result = await this.deps.handleCallback(data.code, attempt.state);
        if (result.success && result.data) {
          // The host stops its server itself right after a successful callback.
          this.slot.forget(attempt.state);
          // The renderer never sees the loopback `code`, so this emit is the
          // only signal that authorization succeeded.
          this.deps.events.emitCompleted({
            integration_id: result.data.integration_id,
            email: result.data.email,
            oauth_state: attempt.state,
          });
          return;
        }
        failure = {
          error: result.error || 'Gmail OAuth callback failed',
          code: result.code,
        };
      }
    } catch (error) {
      logger.error('Gmail OAuth loopback callback threw', {
        error: describeError(error),
      });
      failure = {
        error: describeError(error) || 'Gmail OAuth callback failed',
      };
    }
    return this.reject(attempt, failure);
  }

  /**
   * Release the attempt, stop the loopback server only if this attempt still
   * holds it, signal the renderer, throw.
   */
  private async reject(
    attempt: GmailLoopbackAttempt,
    failure: Failure
  ): Promise<never> {
    const live = await releaseFailedAttempt(this.deps.grantSafety(), attempt);
    this.slot.release(attempt.state);
    this.deps.events.emitFailed({
      integration_id: attempt.integrationId,
      oauth_state: attempt.state,
      error: failure.error,
      ...(failure.code ? { code: String(failure.code) } : {}),
      ...(live ? {} : { stale: true }),
    });
    throw new Error(failure.error);
  }

  /**
   * A browser tab that is closed or left unanswered never calls back, and the
   * host auto-stops the loopback server after `LOOPBACK_SERVER_TIMEOUT_MS`.
   * Abandon the attempt at that same deadline so its status settles and the
   * renderer hears a `TIMEOUT` instead of waiting forever.
   */
  private scheduleAbandon(attempt: GmailLoopbackAttempt): void {
    const timer = setTimeout(() => {
      void this.abandonUnanswered(attempt);
    }, LOOPBACK_SERVER_TIMEOUT_MS);
    timer.unref?.();
    this.abandonTimers.set(attempt.state, { timer, attempt });
  }

  private async abandonUnanswered(
    attempt: GmailLoopbackAttempt
  ): Promise<void> {
    this.abandonTimers.delete(attempt.state);
    // The host's auto-stop shares this deadline, so the server is gone.
    this.slot.forget(attempt.state);
    const live = await releaseFailedAttempt(this.deps.grantSafety(), attempt);
    logger.info('Gmail OAuth attempt abandoned (no callback)', { live });
    this.deps.events.emitFailed({
      integration_id: attempt.integrationId,
      oauth_state: attempt.state,
      error: GMAIL_OAUTH_TIMEOUT_MESSAGE,
      code: OAUTH_TIMEOUT_CODE,
      ...(live ? {} : { stale: true }),
    });
  }

  /**
   * An earlier attempt still held the loopback server when a new attempt
   * started (`GmailLoopbackSlot.acquire`). The new attempt is already the live
   * one, so the old one is only cleaned up and reported stale.
   */
  private dropStale(staleState: string): void {
    const entry = this.abandonTimers.get(staleState);
    this.clearAbandonTimer(staleState);
    this.deps.redirectHandler.unregisterCallback(staleState);
    this.deps
      .grantSafety()
      .oauthStateStore.delete(staleState)
      .catch((error: unknown) => {
        logger.warn('Failed to drop a stale Gmail OAuth state', {
          error: describeError(error),
        });
      });
    if (entry) {
      this.deps.events.emitFailed({
        integration_id: entry.attempt.integrationId,
        oauth_state: staleState,
        error: 'Gmail authorization was replaced by a newer attempt',
        stale: true,
      });
    }
  }

  private clearAbandonTimer(state: string): void {
    const entry = this.abandonTimers.get(state);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.abandonTimers.delete(state);
  }
}
