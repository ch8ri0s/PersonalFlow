// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Bridge the main-process loopback OAuth outcome to the renderer.
 *
 * The RFC 8252 flow exchanges the code entirely in the main process, so the
 * renderer never learns how authorization ended. Without these events its
 * cached status stays "not connected" after a success, and its connect flow
 * waits forever after a denial (DW-201). Payloads are forwarded raw
 * (snake_case); the preload does not transform event payloads.
 */
import { getMainWindow } from '../../../electron/windowManager';
import { GMAIL_OAUTH_FAILED_EVENT } from '../../../shared/ipcChannelAllowlist';
import type {
  GmailOAuthCompletionListener,
  GmailOAuthFailureListener,
} from '../services/oauth/gmailOAuthEvents';

const GMAIL_OAUTH_COMPLETED_EVENT = 'gmail:oauth:completed';

/** The outcome surface of `GmailService`; each method is optional. */
interface GmailOAuthEventSource {
  onOAuthCompleted?: (listener: GmailOAuthCompletionListener) => unknown;
  onOAuthFailed?: (listener: GmailOAuthFailureListener) => unknown;
}

function sendToRenderer(channel: string, data: unknown): void {
  const mainWindow = getMainWindow();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, data);
  }
}

/**
 * Subscribe to the service's loopback outcomes and forward each to the main
 * window. The methods are duck-typed: a service build without one skips it.
 */
export function bridgeGmailOAuthEvents(
  gmailService: GmailOAuthEventSource | null | undefined
): void {
  if (typeof gmailService?.onOAuthCompleted === 'function') {
    gmailService.onOAuthCompleted((data) =>
      sendToRenderer(GMAIL_OAUTH_COMPLETED_EVENT, data)
    );
  }
  if (typeof gmailService?.onOAuthFailed === 'function') {
    gmailService.onOAuthFailed((data) =>
      sendToRenderer(GMAIL_OAUTH_FAILED_EVENT, data)
    );
  }
}
