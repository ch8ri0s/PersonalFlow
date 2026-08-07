// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn API Server
 * Extends the OAuth callback HTTP server with routes for the LinkedIn Chrome extension.
 * Handles contact import, batch import, duplicate checking, name lookup, and contact updates.
 *
 * Routes:
 * - GET  /api/linkedin/health             → Connection check
 * - GET  /api/linkedin/lookup             → Name lookup (existing contact detection)
 * - GET  /api/linkedin/check              → Duplicate check by linkedin_url
 * - POST /api/linkedin/contact            → Single contact import
 * - PUT  /api/linkedin/contact/:id        → Update existing contact
 * - POST /api/linkedin/contacts/batch     → Batch contact import
 * - POST /api/linkedin/diagnostics        → Capture-diagnostics snapshot push
 */

import { IncomingMessage, ServerResponse } from 'node:http';
import { URL } from 'node:url';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { logger } from '../../../utils/logger';

import type {
  CreateContactFn,
  SaveDiagnosticsFn,
  SearchByLinkedinUrlFn,
  SearchByNameFn,
  UpdateContactFn,
} from './linkedinApiHandlers';
import type { ReconcileCaptureFn } from './linkedinImportRouting';

import {
  handleContactImport,
  handleBatchImport,
  handleDiagnosticsReport,
  handleDuplicateCheck,
  handleNameLookup,
  handleContactUpdate,
} from './linkedinApiHandlers';

// Re-export handlers for test compatibility
export {
  handleContactImport,
  handleBatchImport,
  handleDiagnosticsReport,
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

/**
 * Optional allowlist of Chrome extension IDs permitted to talk to this server.
 *
 * The unpacked dev build of extensions/linkedin has no "key" field in its
 * manifest, so its extension ID is not stable across machines/reinstalls —
 * there is nothing fixed to pin against by default. Ops/maintainers can pin
 * it by setting PF_LINKEDIN_EXTENSION_IDS to a comma-separated list of
 * extension IDs (e.g. once the extension ships with a stable key, or for a
 * known-good local install). When unset, any chrome-extension:// origin is
 * accepted, matching prior behavior.
 */
function getAllowedExtensionIds(): string[] {
  const raw = process.env.PF_LINKEDIN_EXTENSION_IDS;
  if (!raw) return [];
  return raw
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

function isAllowedExtensionOrigin(origin: string | undefined): boolean {
  if (!origin?.startsWith('chrome-extension://')) return false;
  const allowedIds = getAllowedExtensionIds();
  if (allowedIds.length === 0) return true;
  const extensionId = origin.slice('chrome-extension://'.length);
  return allowedIds.includes(extensionId);
}

function setCorsHeaders(res: ServerResponse, origin?: string): void {
  if (isAllowedExtensionOrigin(origin)) {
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
  /**
   * Story 57.2 — persists the extension's pushed capture-diagnostics
   * snapshot. Optional: when the host hasn't wired a sink, the route
   * answers 503 rather than silently claiming the push landed.
   */
  saveDiagnostics?: SaveDiagnosticsFn | null;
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

function handleUnauthenticatedRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string
): boolean {
  if (req.method === 'OPTIONS') {
    setCorsHeaders(res, origin);
    res.writeHead(204);
    res.end();
    return true;
  }

  setCorsHeaders(res, origin);

  if (req.method === 'GET' && url.pathname === '/api/linkedin/health') {
    const result = handleHealthCheck();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(result));
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/linkedin/auth') {
    if (!isAllowedExtensionOrigin(origin)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          success: false,
          error: 'Forbidden: only Chrome extensions may request auth tokens',
        })
      );
      return true;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ token: sessionToken }));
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

/**
 * Routes that never create or mutate a Contact: the two read-only lookups
 * (`/lookup`, `/check`) and the diagnostics report, which persists exactly
 * one aggregate settings row and touches no contact data.
 *
 * Grouped apart from `routeContactWriteApi` — the routes that DO write
 * contacts — so the contact-mutating surface stays small and obvious. Both
 * sit behind the same auth gate and rate limiter in `routeAuthenticatedApi`.
 */
function routeNonContactApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  handlers: LinkedinApiHandlers
): boolean {
  if (req.method === 'GET' && url.pathname === '/api/linkedin/lookup') {
    const firstName = url.searchParams.get('first_name') || '';
    const lastName = url.searchParams.get('last_name') || '';
    handleAsyncRoute(res, 'lookup', () =>
      handleNameLookup(firstName, lastName, handlers.searchByName)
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

  // Story 57.2: the extension→app diagnostics PUSH — the only direction that
  // exists (the app is the server and cannot read chrome.storage.local).
  // Authenticated and rate-limited exactly like its siblings.
  if (req.method === 'POST' && url.pathname === '/api/linkedin/diagnostics') {
    handleAsyncRoute(res, 'diagnostics', () =>
      parseJsonBody(req).then((body) =>
        handleDiagnosticsReport(body, handlers.saveDiagnostics)
      )
    );
    return true;
  }

  return false;
}

/** Contact create/update routes — the only ones that persist a capture. */
function routeContactWriteApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  handlers: LinkedinApiHandlers
): boolean {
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

  return false;
}

function routeAuthenticatedApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  handlers: LinkedinApiHandlers
): boolean {
  if (enforceRateLimit(req, res, url)) return true;

  return (
    routeNonContactApi(req, res, url, handlers) ||
    routeContactWriteApi(req, res, url, handlers)
  );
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
  if (isAllowedExtensionOrigin(origin)) {
    recordExtensionContact();
  }

  if (handleUnauthenticatedRoute(req, res, url, origin)) {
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

  if (routeAuthenticatedApi(req, res, url, handlers)) {
    return true;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ success: false, error: 'Not found' }));
  return true;
}
