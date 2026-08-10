// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn API Server
 * Extends the OAuth callback HTTP server with routes for the LinkedIn Chrome extension.
 * Handles contact import, batch import, duplicate checking, name lookup, and contact updates.
 *
 * Routes:
 * - GET  /api/linkedin/health             → Connection check
 * - GET  /api/linkedin/auth               → Session token (pinned extension only)
 * - GET  /api/linkedin/lookup             → Name lookup (existing contact detection)
 * - GET  /api/linkedin/check              → Duplicate check by linkedin_url
 * - POST /api/linkedin/contact            → Single contact import
 * - PUT  /api/linkedin/contact/:id        → Update existing contact
 * - POST /api/linkedin/contacts/batch     → Batch contact import
 */

import { IncomingMessage, ServerResponse } from 'node:http';
import { URL } from 'node:url';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { logger } from '../../../utils/logger';

import type {
  CreateContactFn,
  SearchByLinkedinUrlFn,
  SearchByNameFn,
  UpdateContactFn,
} from './linkedinApiHandlers';
import type { ReconcileCaptureFn } from './linkedinImportRouting';
import { enforceCaptureConsent } from './captureConsentGate';

import {
  handleContactImport,
  handleBatchImport,
  handleDuplicateCheck,
  handleNameLookup,
  handleContactUpdate,
} from './linkedinApiHandlers';

// Re-export handlers for test compatibility
export {
  handleContactImport,
  handleBatchImport,
  handleDuplicateCheck,
  handleNameLookup,
  handleContactUpdate,
};

// Max request body size (1MB)
const MAX_BODY_SIZE = 1024 * 1024;

// --- Rate Limiting (sliding window) ---

export const rate_limit_store = new Map<string, number[]>();
const RATE_LIMIT_BATCH_MAX = 5; // requests per window
const RATE_LIMIT_OTHERS_MAX = 30; // requests per window
const RATE_LIMIT_WINDOW_MS = 60_000; // 1 minute
const MAX_RATE_LIMIT_KEYS = 1000;
const CLEANUP_INTERVAL_MS = 5 * 60_000; // 5 minutes

/**
 * Evict stale keys from rate_limit_store.
 * Exported for testability — called by setInterval every CLEANUP_INTERVAL_MS.
 */
export function cleanup_rate_limit_store(): void {
  const now = Date.now();
  const window_start = now - RATE_LIMIT_WINDOW_MS;
  for (const [key, timestamps] of rate_limit_store) {
    const active = timestamps.filter((ts) => ts > window_start);
    if (active.length === 0) {
      rate_limit_store.delete(key);
    } else {
      rate_limit_store.set(key, active);
    }
  }
}

// Periodic cleanup: evict stale keys to prevent unbounded memory growth
setInterval(cleanup_rate_limit_store, CLEANUP_INTERVAL_MS).unref();

function is_rate_limited(client_key: string, is_batch: boolean): boolean {
  const now = Date.now();
  const window_start = now - RATE_LIMIT_WINDOW_MS;
  const max = is_batch ? RATE_LIMIT_BATCH_MAX : RATE_LIMIT_OTHERS_MAX;

  // Cap the number of tracked keys to prevent unbounded memory growth
  if (rate_limit_store.size > MAX_RATE_LIMIT_KEYS) {
    const firstKey = rate_limit_store.keys().next().value;
    if (firstKey) rate_limit_store.delete(firstKey);
  }

  let timestamps = rate_limit_store.get(client_key);
  if (!timestamps) {
    timestamps = [];
    rate_limit_store.set(client_key, timestamps);
  }

  // Drop timestamps outside the sliding window
  const filtered = timestamps.filter((ts) => ts > window_start);
  rate_limit_store.set(client_key, filtered);

  if (filtered.length >= max) {
    return true;
  }

  filtered.push(now);
  return false;
}

// Session auth token — generated once per app launch.
let sessionToken: string = randomUUID();

export function getLinkedinApiToken(): string {
  return sessionToken;
}

export function resetLinkedinApiToken(): void {
  sessionToken = randomUUID();
}

// --- Extension liveness ---
//
// Tracks the last time a genuine Chrome-extension request reached this server.
// This is the real "the extension is installed and actively talking to us"
// signal — distinct from "our local server is up" (which is always true while
// the app runs, so the /health self-ping cannot tell the two apart).
//
// The extension pings every ~60s (chrome.alarms 'healthCheck') and, on each
// success, refreshes its token via GET /api/linkedin/auth — a cross-origin
// request that carries a `chrome-extension://` Origin. The app's own
// main-process self-ping to /health has no Origin, so it never counts here.
let lastExtensionContactAt: number | null = null;

/**
 * Extension is considered connected if it contacted within this window. The
 * heartbeat is ~60s, so 120s tolerates one missed beat without flickering.
 */
export const EXTENSION_CONTACT_WINDOW_MS = 120_000;

/** Stamp that a genuine extension request just reached the server. */
export function recordExtensionContact(): void {
  lastExtensionContactAt = Date.now();
}

/** Epoch ms of the last extension contact, or null if never seen this launch. */
export function getLastExtensionContactAt(): number | null {
  return lastExtensionContactAt;
}

/** Whether the extension has contacted the server within the freshness window. */
export function isExtensionConnected(now: number = Date.now()): boolean {
  return (
    lastExtensionContactAt !== null &&
    now - lastExtensionContactAt < EXTENSION_CONTACT_WINDOW_MS
  );
}

/**
 * Parse JSON body from incoming HTTP request
 */
export async function parseJsonBody(req: any): Promise<any> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let destroyed = false;

    req.on('data', (chunk: Buffer) => {
      if (destroyed) return;
      size += chunk.length;
      if (size > MAX_BODY_SIZE) {
        destroyed = true;
        req.destroy();
        reject(new Error('Request body too large'));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8');
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });

    req.on('error', reject);
  });
}

export function handleHealthCheck(): { status: string } {
  return { status: 'ok' };
}

// --- CORS & Auth ---

const CHROME_EXTENSION_SCHEME = 'chrome-extension://';

/**
 * Extract the extension ID from a `chrome-extension://<id>` Origin header.
 * Returns null for any non-extension origin (including a missing Origin, as
 * on the app's own main-process self-ping).
 *
 * Chrome sends the Origin as scheme + ID with no path, but we defensively
 * strip anything after the first `/` so a crafted `chrome-extension://good/../evil`
 * style value can never be compared as a whole against the pin list.
 */
function extractExtensionId(origin: string | undefined): string | null {
  if (!origin?.startsWith(CHROME_EXTENSION_SCHEME)) return null;
  const id = origin.slice(CHROME_EXTENSION_SCHEME.length).split('/')[0].trim();
  return id.length > 0 ? id : null;
}

/**
 * Ops override: an explicit allowlist of Chrome extension IDs permitted to
 * talk to this server, from PF_LINKEDIN_EXTENSION_IDS (comma-separated).
 *
 * The unpacked dev build of extensions/linkedin has no "key" field in its
 * manifest, so its extension ID is not stable across machines/reinstalls —
 * there is nothing fixed to ship as a default. When this env var is set it is
 * AUTHORITATIVE and disables trust-on-first-use pinning entirely; when unset
 * (the normal case) the TOFU pin below governs.
 */
function getEnvAllowedExtensionIds(): string[] {
  const raw = process.env.PF_LINKEDIN_EXTENSION_IDS;
  if (!raw) return [];
  return raw
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

/**
 * Read the host-persisted TOFU pin list.
 *
 * Returns `null` when the host did not wire `getApprovedExtensionIds` — that
 * means there is no place to persist a pin, so the server degrades to the
 * pre-pinning behavior (accept any extension origin) rather than locking the
 * extension out.
 */
function getPinnedExtensionIds(
  handlers?: Pick<LinkedinApiHandlers, 'getApprovedExtensionIds'>
): string[] | null {
  const read = handlers?.getApprovedExtensionIds;
  if (!read) return null;
  try {
    const ids = read();
    if (!Array.isArray(ids)) return [];
    return ids.filter((id): id is string => typeof id === 'string' && !!id);
  } catch (error) {
    logger.warn('LinkedIn API: failed to read approved extension IDs', {
      error: (error as Error).message,
    });
    // Fail into TOFU (empty pin list) rather than allow-all.
    return [];
  }
}

type ExtensionOriginDecision =
  | { allowed: true; extension_id: string; pinnable: boolean }
  | {
      allowed: false;
      extension_id: string | null;
      reason: 'not_extension' | 'not_env_allowlisted' | 'not_pinned';
    };

/**
 * Decide whether an Origin may talk to the LinkedIn API server, and — when it
 * may — whether this request is the one that gets to claim the TOFU pin.
 *
 * Precedence:
 *  1. PF_LINKEDIN_EXTENSION_IDS set → membership in that list, full stop.
 *  2. No pin persistence wired      → legacy allow-all for extension origins.
 *  3. Pin list empty                → allow AND mark pinnable (first caller wins).
 *  4. Pin list non-empty            → membership in the pin list.
 */
function evaluateExtensionOrigin(
  origin: string | undefined,
  handlers?: Pick<LinkedinApiHandlers, 'getApprovedExtensionIds'>
): ExtensionOriginDecision {
  const extension_id = extractExtensionId(origin);
  if (!extension_id) {
    return { allowed: false, extension_id: null, reason: 'not_extension' };
  }

  const envIds = getEnvAllowedExtensionIds();
  if (envIds.length > 0) {
    return envIds.includes(extension_id)
      ? { allowed: true, extension_id, pinnable: false }
      : { allowed: false, extension_id, reason: 'not_env_allowlisted' };
  }

  const pinned = getPinnedExtensionIds(handlers);
  if (pinned === null) {
    return { allowed: true, extension_id, pinnable: false };
  }
  if (pinned.length === 0) {
    return { allowed: true, extension_id, pinnable: true };
  }
  return pinned.includes(extension_id)
    ? { allowed: true, extension_id, pinnable: false }
    : { allowed: false, extension_id, reason: 'not_pinned' };
}

function isAllowedExtensionOrigin(
  origin: string | undefined,
  handlers?: Pick<LinkedinApiHandlers, 'getApprovedExtensionIds'>
): boolean {
  return evaluateExtensionOrigin(origin, handlers).allowed;
}

function setCorsHeaders(
  res: ServerResponse,
  origin?: string,
  handlers?: Pick<LinkedinApiHandlers, 'getApprovedExtensionIds'>
): void {
  if (isAllowedExtensionOrigin(origin, handlers)) {
    res.setHeader('Access-Control-Allow-Origin', origin as string);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-PF-Token');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function validateAuthToken(req: IncomingMessage): boolean {
  const token = req.headers['x-pf-token'];
  if (typeof token !== 'string') return false;
  // Constant-time comparison to prevent timing side-channel attacks (CWE-208).
  const a = Buffer.from(token);
  const b = Buffer.from(sessionToken);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// --- Handler interface ---

export interface LinkedinApiHandlers {
  createContact: CreateContactFn;
  searchByLinkedinUrl: SearchByLinkedinUrlFn;
  searchByName: SearchByNameFn;
  updateContact: UpdateContactFn;
  onContactImported?: (data: any) => void;
  /**
   * Story 50.5 — routes a matched capture's company/job_title/location
   * through the diff/apply reconciliation engine. Optional: `undefined`
   * (e.g. `captureReconciler` not yet wired at boot) falls back to the
   * pre-50.5 blind update inside `routeSingleCapture`.
   */
  reconcileCapture?: ReconcileCaptureFn | null;

  // --- Trust-on-first-use extension pinning (optional; see
  // `evaluateExtensionOrigin`). All three are optional so a handlers object
  // built without them degrades to the pre-pinning behavior instead of
  // throwing or locking the extension out.

  /**
   * Synchronously read the extension IDs this install has approved.
   * MUST be sync — `routeLinkedinApi` writes its response inline, so the host
   * keeps a warm in-memory cache and persists asynchronously behind it.
   * Omitted → no pin store → legacy allow-any-extension behavior.
   */
  getApprovedExtensionIds?: () => string[];

  /**
   * Persist a newly pinned extension ID (fire-and-forget on the host side).
   * Called at most once per install while the pin list is empty.
   */
  recordApprovedExtensionId?: (extensionId: string) => void;

  /**
   * Notify the host that an unapproved extension asked for a token and was
   * refused, so it can surface an approve/deny prompt. Fired only for TOFU
   * refusals — when PF_LINKEDIN_EXTENSION_IDS is authoritative, an in-app
   * approval could not change the outcome, so no prompt is raised.
   */
  onExtensionApprovalRequired?: (extensionId: string) => void;

  /**
   * Synchronous read of the `linkedin_extension_capture` Consent entity —
   * "has the user explicitly allowed the Chrome extension to capture contacts
   * into the knowledge graph?"
   *
   * MUST be sync for the same reason as `getApprovedExtensionIds`: the router
   * writes its response inline and cannot await. The host keeps a warm boolean
   * (`ExtensionCaptureConsentGate`) whose authoritative value is the Consent
   * entity.
   *
   * Optional so a handlers object built WITHOUT it behaves exactly as before
   * (no gate). Every production wiring in `src/plugins/linkedin/index.ts`
   * supplies it, and the gate itself fails closed.
   */
  isCaptureConsentGranted?: () => boolean;
}

// --- Route helpers ---

function sendJsonResponse(
  res: ServerResponse,
  status: number,
  body: any,
  onContactImported?: (data: any) => void
): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
  if (status === 200 && body?.data && onContactImported) {
    onContactImported(body.data);
  }
}

function handleAsyncRoute(
  res: ServerResponse,
  routeName: string,
  fn: () => Promise<{ status: number; body: any }>,
  onContactImported?: (data: any) => void
): void {
  fn()
    .then((result) =>
      sendJsonResponse(res, result.status, result.body, onContactImported)
    )
    .catch((error) => {
      logger.error(`LinkedIn ${routeName} route error`, {
        error: (error as Error).message,
      });
      const status =
        routeName.includes('check') || routeName.includes('lookup') ? 500 : 400;
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          success: false,
          error: (error as Error).message || 'Internal error',
        })
      );
    });
}

// --- Unauthenticated routes ---

/** Best-effort host callback — a throwing host must never break the route. */
function safeInvokeHostHook(
  hook: ((extensionId: string) => void) | undefined,
  extensionId: string,
  hookName: string
): void {
  if (!hook) return;
  try {
    hook(extensionId);
  } catch (error) {
    logger.warn(`LinkedIn API: ${hookName} hook failed`, {
      extension_id: extensionId,
      error: (error as Error).message,
    });
  }
}

/**
 * GET /api/linkedin/auth — hands the per-session X-PF-Token to the extension.
 *
 * This is the only route that discloses the token, so it is where the pin is
 * claimed and enforced: the first extension to ask is remembered, and every
 * other extension ID is refused thereafter.
 */
function handleAuthRoute(
  res: ServerResponse,
  origin: string,
  handlers: LinkedinApiHandlers
): void {
  const decision = evaluateExtensionOrigin(origin, handlers);

  if (!decision.allowed) {
    if (decision.reason === 'not_pinned' && decision.extension_id) {
      logger.warn(
        'LinkedIn API: refused auth token for an unapproved Chrome extension',
        { extension_id: decision.extension_id }
      );
      safeInvokeHostHook(
        handlers.onExtensionApprovalRequired,
        decision.extension_id,
        'onExtensionApprovalRequired'
      );
    }
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        success: false,
        error:
          decision.reason === 'not_extension'
            ? 'Forbidden: only Chrome extensions may request auth tokens'
            : 'Forbidden: this Chrome extension is not approved for this PersonalFLOW install',
      })
    );
    return;
  }

  // Trust on first use: claim the pin BEFORE handing out the token, so a
  // second extension racing the first cannot also be treated as "first".
  if (decision.pinnable) {
    safeInvokeHostHook(
      handlers.recordApprovedExtensionId,
      decision.extension_id,
      'recordApprovedExtensionId'
    );
  }

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ token: sessionToken }));
}

function handleUnauthenticatedRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string,
  handlers: LinkedinApiHandlers
): boolean {
  if (req.method === 'OPTIONS') {
    setCorsHeaders(res, origin, handlers);
    res.writeHead(204);
    res.end();
    return true;
  }

  setCorsHeaders(res, origin, handlers);

  if (req.method === 'GET' && url.pathname === '/api/linkedin/health') {
    const result = handleHealthCheck();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(result));
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/linkedin/auth') {
    handleAuthRoute(res, origin, handlers);
    return true;
  }

  return false;
}

// --- Authenticated routes ---

function enforceRateLimit(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL
): boolean {
  const client_key = `socket:${req.socket.remoteAddress ?? 'unknown'}`;
  const is_batch =
    req.method === 'POST' && url.pathname === '/api/linkedin/contacts/batch';

  if (!is_rate_limited(client_key, is_batch)) return false;

  logger.warn('LinkedIn API rate limit exceeded', {
    client_key,
    pathname: url.pathname,
  });
  res.writeHead(429, {
    'Content-Type': 'application/json',
    'Retry-After': '60',
  });
  res.end(
    JSON.stringify({
      success: false,
      error: 'Rate limit exceeded. Please try again later.',
    })
  );
  return true;
}

function routeAuthenticatedApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  handlers: LinkedinApiHandlers
): boolean {
  if (enforceRateLimit(req, res, url)) return true;

  if (req.method === 'GET' && url.pathname === '/api/linkedin/lookup') {
    const firstName = url.searchParams.get('first_name') || '';
    const lastName = url.searchParams.get('last_name') || '';
    handleAsyncRoute(res, 'lookup', () =>
      handleNameLookup(firstName, lastName, handlers.searchByName)
    );
    return true;
  }

  const updateMatch = url.pathname.match(
    /^\/api\/linkedin\/contact\/([a-f0-9-]+)$/
  );
  if (req.method === 'PUT' && updateMatch) {
    handleAsyncRoute(
      res,
      'contact-update',
      () =>
        parseJsonBody(req).then((body) =>
          handleContactUpdate(updateMatch[1], body, handlers.updateContact)
        ),
      handlers.onContactImported
    );
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/linkedin/contact') {
    handleAsyncRoute(
      res,
      'contact-import',
      () =>
        parseJsonBody(req).then((body) =>
          handleContactImport(
            body,
            handlers.createContact,
            handlers.searchByLinkedinUrl,
            handlers.updateContact,
            handlers.reconcileCapture
          )
        ),
      handlers.onContactImported
    );
    return true;
  }

  if (
    req.method === 'POST' &&
    url.pathname === '/api/linkedin/contacts/batch'
  ) {
    handleAsyncRoute(
      res,
      'batch-import',
      () =>
        parseJsonBody(req).then((body) =>
          handleBatchImport(
            body,
            handlers.createContact,
            handlers.searchByLinkedinUrl,
            handlers.updateContact,
            handlers.reconcileCapture
          )
        ),
      handlers.onContactImported
    );
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/linkedin/check') {
    const linkedinUrl = url.searchParams.get('linkedin_url') || '';
    handleAsyncRoute(res, 'check', () =>
      handleDuplicateCheck(linkedinUrl, handlers.searchByLinkedinUrl)
    );
    return true;
  }

  return false;
}

// --- Main router ---

export function routeLinkedinApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  handlers: LinkedinApiHandlers
): boolean {
  const origin = req.headers.origin || '';

  if (!url.pathname.startsWith('/api/linkedin/')) {
    return false;
  }

  // Genuine extension traffic carries a chrome-extension:// Origin (the app's
  // own main-process self-ping does not). Stamp liveness before routing so the
  // health poll can report whether the extension is actually installed/active.
  if (isAllowedExtensionOrigin(origin, handlers)) {
    recordExtensionContact();
  }

  if (handleUnauthenticatedRoute(req, res, url, origin, handlers)) {
    return true;
  }

  if (!validateAuthToken(req)) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        success: false,
        error: 'Unauthorized: missing or invalid X-PF-Token header',
      })
    );
    return true;
  }

  // Defense in depth: a token minted before the pin existed (or leaked to a
  // second extension any other way) is still refused on the write routes if
  // the caller's Origin is an extension we have not approved. Chrome forbids
  // an extension from forging its own Origin header, so this is a real gate
  // for extension callers; a no-Origin caller (the app itself) is unaffected.
  const originDecision = evaluateExtensionOrigin(origin, handlers);
  if (!originDecision.allowed && originDecision.extension_id) {
    logger.warn('LinkedIn API: refused request from an unapproved extension', {
      extension_id: originDecision.extension_id,
      pathname: url.pathname,
    });
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        success: false,
        error:
          'Forbidden: this Chrome extension is not approved for this PersonalFLOW install',
      })
    );
    return true;
  }

  // Explicit opt-in gate: no `linkedin_extension_capture` consent, no
  // knowledge-graph access. Deliberately AFTER auth/pinning (so an unapproved
  // extension still learns it is unapproved, not "unconsented") and BEFORE any
  // route dispatch, so nothing below can read or write the graph.
  if (enforceCaptureConsent(res, url, handlers.isCaptureConsentGranted)) {
    return true;
  }

  if (routeAuthenticatedApi(req, res, url, handlers)) {
    return true;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ success: false, error: 'Not found' }));
  return true;
}
