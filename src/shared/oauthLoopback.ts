// SPDX-License-Identifier: EUPL-1.2
/**
 * The host's single OAuth loopback slot, as plugins observe it.
 *
 * `OAuthRedirectHandler` (main process) owns the slot. Plugins only see it
 * through `PluginContext['oauth']`, but Outlook's stale-attempt recovery keys
 * on both values below, so they live here — one definition, imported by the
 * host and by every plugin that reacts to them.
 */

/** Error message `startLoopbackServer` throws when the slot is already taken. */
export const LOOPBACK_BUSY_MESSAGE = 'Loopback server already running';

/** How long the host keeps a loopback server alive before auto-stopping it. */
export const LOOPBACK_SERVER_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Failure code an OAuth flow reports when its loopback attempt got no
 * callback before the server's auto-stop (the browser tab was closed or left
 * unanswered). Shared so the renderer can show timeout copy for it.
 */
export const OAUTH_TIMEOUT_CODE = 'TIMEOUT';
