// SPDX-License-Identifier: EUPL-1.2
/**
 * networkGuard - Enforces the network allowlist at both network layers.
 *
 * `NetworkAllowlistService` states which outbound connections are legitimate and
 * the Privacy panel shows that list to the user. This module makes it binding.
 *
 * Two layers, because they see different traffic:
 *
 *   - `installSessionGuard` covers Chromium: renderer fetch/XHR, images,
 *     stylesheets, and the embedded LinkedIn tab.
 *   - `installNodeGuard` covers the main process, which reaches Gmail,
 *     LinkedIn, Microsoft Graph, OAuth endpoints, Opik and the AI providers
 *     through Node's `fetch` — traffic Chromium's stack never sees.
 *
 * Enforcing only the first would leave the policy unenforced exactly where the
 * sensitive data flows.
 *
 * Story 6-11: No Third-Party Data Transmission.
 * Design: docs/04-specification/patterns/network-allowlist-enforcement.md
 */

import type { Session } from 'electron';
import { verifyRequest } from '../../services/kg/privacy/NetworkAllowlistService';
import { logger } from '../../utils/logger';

/** Thrown when main-process code attempts a non-allowlisted connection. */
export class NetworkPolicyError extends Error {
  constructor(public readonly url: string) {
    super(
      `Blocked outbound request to a non-allowlisted host: ${safeHost(url)}. ` +
        'Add it to ALLOWED_DOMAINS in NetworkAllowlistService.ts with a ' +
        'justification if this connection is legitimate.'
    );
    this.name = 'NetworkPolicyError';
  }
}

/**
 * Schemes that never leave the machine and must not be policed. Blocking these
 * would break the renderer itself (local bundle, devtools, blob/data URLs) and
 * the LinkedIn extension's own pages.
 */
const LOCAL_SCHEMES = new Set([
  'file:',
  'data:',
  'blob:',
  'devtools:',
  'chrome:',
  'chrome-extension:',
  'about:',
]);

/** Sessions already guarded — `setupCSP()` runs on every window creation. */
const guardedSessions = new WeakSet<Session>();

/** True when the URL is local-only and therefore exempt from the allowlist. */
function isLocalScheme(url: string): boolean {
  try {
    return LOCAL_SCHEMES.has(new URL(url).protocol);
  } catch {
    // Unparseable URLs are not something we can vouch for.
    return false;
  }
}

/** Hostname for logging — never log the full URL, it may carry query data. */
function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '<unparseable url>';
  }
}

/**
 * Block non-allowlisted requests made through Chromium's network stack.
 *
 * Idempotent: installing twice on the same session is a no-op, so it is safe to
 * call from per-window setup.
 *
 * @param targetSession - the session to guard (default session, or a partition)
 */
export function installSessionGuard(targetSession: Session): void {
  if (guardedSessions.has(targetSession)) {
    return;
  }
  guardedSessions.add(targetSession);

  targetSession.webRequest.onBeforeRequest(
    { urls: ['<all_urls>'] },
    (details, callback) => {
      if (isLocalScheme(details.url) || verifyRequest(details.url)) {
        callback({ cancel: false });
        return;
      }

      logger.warn('Blocked non-allowlisted request (renderer)', {
        host: safeHost(details.url),
        resourceType: details.resourceType,
      });
      callback({ cancel: true });
    }
  );

  logger.info('Network allowlist enforced on session');
}

/**
 * Block non-allowlisted requests made from the main process.
 *
 * Wraps `globalThis.fetch`, which every outbound call in `src/services/**`,
 * `src/electron/**` and `src/plugins/**` goes through. Idempotent.
 *
 * Known gap: `electron-updater` uses Node's `https` module directly and is not
 * covered here; it targets github.com, which is allowlisted. The host-coverage
 * test is the backstop for any future non-`fetch` caller.
 */
export function installNodeGuard(): void {
  const current = globalThis.fetch as typeof globalThis.fetch & {
    __allowlistGuarded?: boolean;
  };
  if (current?.__allowlistGuarded) {
    return;
  }

  const guarded = async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    const url = resolveRequestUrl(input);

    if (!isLocalScheme(url) && !verifyRequest(url)) {
      logger.warn('Blocked non-allowlisted request (main process)', {
        host: safeHost(url),
      });
      throw new NetworkPolicyError(url);
    }

    return current(input, init);
  };

  (
    guarded as typeof guarded & { __allowlistGuarded: boolean }
  ).__allowlistGuarded = true;
  globalThis.fetch = guarded as typeof globalThis.fetch;

  logger.info('Network allowlist enforced on main-process fetch');
}

/** Normalize the several shapes `fetch` accepts into a URL string. */
function resolveRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}
