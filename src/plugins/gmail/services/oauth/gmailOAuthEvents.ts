// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail loopback OAuth outcome events.
 *
 * The RFC 8252 loopback flow finishes entirely in the main process (the
 * renderer never sees the OAuth `code`), so these events are the renderer's
 * only signal that an attempt ended. The Gmail plugin's IPC layer subscribes
 * and forwards them as `gmail:oauth:completed` / `gmail:oauth:failed`.
 *
 * Payloads are main-side snake_case and keyed by the attempt's `oauth_state`.
 */
import { logger } from '../../../../utils/logger.js';
import {
  GMAIL_OAUTH_REPLACED_CODE,
  GMAIL_OAUTH_REPLACED_ERROR,
} from '../../../../shared/ipcChannelAllowlist';

/** A loopback attempt exchanged its code and the Integration is `connected`. */
export interface GmailOAuthCompletion {
  integration_id: string;
  email: string;
  oauth_state: string;
}

/** A loopback attempt ended without a grant (DW-201). */
export interface GmailOAuthFailure {
  integration_id: string;
  oauth_state: string;
  error: string;
  /**
   * Machine code when the failure has one (e.g. `CONSENT_REQUIRED`, or
   * `GMAIL_OAUTH_TIMEOUT` when no callback ever arrived, `GMAIL_OAUTH_REPLACED`
   * when a newer Connect replaced the attempt).
   */
  code?: string;
}

export type GmailOAuthCompletionListener = (data: GmailOAuthCompletion) => void;
export type GmailOAuthFailureListener = (data: GmailOAuthFailure) => void;

function notifyAll<T>(
  listeners: ReadonlySet<(data: T) => void>,
  data: T,
  label: string
): void {
  for (const listener of listeners) {
    try {
      listener(data);
    } catch (error) {
      logger.warn(`Gmail ${label} listener threw:`, error as Error);
    }
  }
}

/** Listener sets for loopback OAuth outcomes. A throwing listener is logged. */
export class GmailOAuthEvents {
  private readonly completedListeners = new Set<GmailOAuthCompletionListener>();
  private readonly failedListeners = new Set<GmailOAuthFailureListener>();

  /** Subscribe to successful completions. Returns an unsubscribe function. */
  onCompleted(listener: GmailOAuthCompletionListener): () => void {
    this.completedListeners.add(listener);
    return () => {
      this.completedListeners.delete(listener);
    };
  }

  /** Subscribe to failed attempts. Returns an unsubscribe function. */
  onFailed(listener: GmailOAuthFailureListener): () => void {
    this.failedListeners.add(listener);
    return () => {
      this.failedListeners.delete(listener);
    };
  }

  emitCompleted(data: GmailOAuthCompletion): void {
    notifyAll(this.completedListeners, data, 'onOAuthCompleted');
  }

  emitFailed(data: GmailOAuthFailure): void {
    notifyAll(this.failedListeners, data, 'onOAuthFailed');
  }

  /**
   * DW-310 — a newer Connect replaced the attempt `oauth_state`: end it
   * quietly with {@link GMAIL_OAUTH_REPLACED_CODE} so the renderer drops its
   * pending-consent marker instead of waiting forever.
   */
  emitReplaced(integration_id: string, oauth_state: string): void {
    this.emitFailed({
      integration_id,
      oauth_state,
      error: GMAIL_OAUTH_REPLACED_ERROR,
      code: GMAIL_OAUTH_REPLACED_CODE,
    });
  }
}
