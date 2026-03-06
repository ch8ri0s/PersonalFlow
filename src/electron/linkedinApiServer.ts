/**
 * LinkedIn API Server
 * Extends the OAuth callback HTTP server with routes for the LinkedIn Chrome extension.
 * Handles contact import, batch import, duplicate checking, and health checks.
 *
 * Routes:
 * - GET  /api/linkedin/health          → Connection check
 * - POST /api/linkedin/contact         → Single contact import
 * - POST /api/linkedin/contacts/batch  → Batch contact import
 * - GET  /api/linkedin/check           → Duplicate check by linkedin_url
 */

import { IncomingMessage, ServerResponse } from 'http';
import { URL } from 'url';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { logger } from '../utils/logger';

// Max request body size (1MB)
const MAX_BODY_SIZE = 1024 * 1024;

// App version (read at startup)
const APP_VERSION = process.env.npm_package_version || '0.0.0';

// Session auth token — generated once per app launch.
// The Chrome extension must present this token via the X-PF-Token header.
let sessionToken: string = randomUUID();

/**
 * Get the current session auth token.
 * Exposed via IPC so the renderer/extension can retrieve it.
 */
export function getLinkedinApiToken(): string {
  return sessionToken;
}

/**
 * Reset the session token (primarily for testing).
 */
export function resetLinkedinApiToken(): void {
  sessionToken = randomUUID();
}

// Zod schemas for request validation
const contactDataSchema = z.object({
  first_name: z.string().min(1, 'first_name is required'),
  last_name: z.string().min(1, 'last_name is required'),
  email: z.string().email().optional(),
  emails: z
    .array(
      z.union([
        z.string().email(),
        z.object({
          address: z.string().email(),
          type: z.string().optional(),
          is_primary: z.boolean().optional(),
        }),
      ])
    )
    .optional(),
  phone: z.string().optional(),
  phones: z
    .array(
      z.union([
        z.string(),
        z.object({
          number: z.string(),
          type: z.string().optional(),
          is_primary: z.boolean().optional(),
          country_code: z.string().optional(),
        }),
      ])
    )
    .optional(),
  job_title: z.string().optional(),
  company: z.string().optional(),
  linkedin_url: z.string().url().optional(),
  location: z.string().optional(),
  profile_photo_url: z.string().url().optional(),
  company_logo_url: z.string().url().optional(),
  notes: z.string().optional(),
  tags: z.array(z.string()).optional(),
  source: z.string().optional(),
});

const contactImportSchema = z.object({
  contact_data: contactDataSchema,
  duplicate_handling: z
    .enum(['check', 'skip', 'create_anyway'])
    .default('check'),
});

const batchImportSchema = z.object({
  contacts: z.array(contactDataSchema).min(1).max(100),
  duplicate_handling: z
    .enum(['check', 'skip', 'create_anyway'])
    .default('skip'),
});

// Types for service callbacks
type CreateContactFn = (options: any) => Promise<any>;
type SearchByLinkedinUrlFn = (url: string) => Promise<any>;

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

/**
 * Health check handler
 */
export function handleHealthCheck(): { status: string; version: string } {
  return { status: 'ok', version: APP_VERSION };
}

/**
 * Single contact import handler
 */
export async function handleContactImport(
  body: any,
  createContact: CreateContactFn,
  _searchByLinkedinUrl: SearchByLinkedinUrlFn
): Promise<{ status: number; body: any }> {
  // Validate request
  const parsed = contactImportSchema.safeParse(body);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      },
    };
  }

  const { contact_data, duplicate_handling } = parsed.data;

  try {
    // Normalize emails from string array to object array
    const normalizedEmails = contact_data.emails?.map((e) =>
      typeof e === 'string' ? { address: e, is_primary: false } : e
    );

    // Normalize phones from string array to object array
    const normalizedPhones = contact_data.phones?.map((p) =>
      typeof p === 'string' ? { number: p, is_primary: false } : p
    );

    const result = await createContact({
      contact_data: {
        ...contact_data,
        emails: normalizedEmails,
        phones: normalizedPhones,
      },
      auto_deduplicate: duplicate_handling === 'check',
      skip_deduplication: duplicate_handling === 'create_anyway',
      create_relations: true,
    });

    if (!result.success) {
      return {
        status: 500,
        body: {
          success: false,
          error: result.error || 'Contact creation failed',
        },
      };
    }

    return {
      status: 200,
      body: {
        success: true,
        data: {
          contact: result.data.contact,
          was_merged: result.data.was_merged,
          duplicates_found: result.data.duplicates_found || [],
          is_new:
            !result.data.was_merged &&
            (result.data.duplicates_found || []).length === 0,
        },
      },
    };
  } catch (error) {
    logger.error('LinkedIn contact import error', {
      error: (error as Error).message,
      stack: (error as Error).stack,
    });
    return {
      status: 500,
      body: { success: false, error: 'Internal server error' },
    };
  }
}

/**
 * Batch contact import handler
 */
export async function handleBatchImport(
  body: any,
  createContact: CreateContactFn,
  _searchByLinkedinUrl: SearchByLinkedinUrlFn
): Promise<{ status: number; body: any }> {
  const parsed = batchImportSchema.safeParse(body);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      },
    };
  }

  const { contacts, duplicate_handling } = parsed.data;
  const results: Array<{ name: string; status: string; id?: string }> = [];
  let imported = 0;
  let skipped = 0;
  const duplicates: Array<{ name: string; match_reason: string }> = [];

  for (const contact of contacts) {
    try {
      const normalizedEmails = contact.emails?.map((e) =>
        typeof e === 'string' ? { address: e, is_primary: false } : e
      );
      const normalizedPhones = contact.phones?.map((p) =>
        typeof p === 'string' ? { number: p, is_primary: false } : p
      );

      const result = await createContact({
        contact_data: {
          ...contact,
          emails: normalizedEmails,
          phones: normalizedPhones,
        },
        auto_deduplicate: duplicate_handling !== 'create_anyway',
        skip_deduplication: duplicate_handling === 'create_anyway',
        create_relations: true,
      });

      const name = `${contact.first_name} ${contact.last_name}`;
      if (result.success) {
        if (result.data.was_merged) {
          results.push({
            name,
            status: 'merged',
            id: result.data.contact?.id,
          });
          imported++;
        } else if (
          (result.data.duplicates_found || []).length > 0 &&
          duplicate_handling === 'skip'
        ) {
          results.push({ name, status: 'skipped_duplicate' });
          duplicates.push({ name, match_reason: 'existing_contact' });
          skipped++;
        } else {
          results.push({
            name,
            status: 'created',
            id: result.data.contact?.id,
          });
          imported++;
        }
      } else {
        results.push({ name, status: 'error' });
        skipped++;
      }
    } catch {
      const name = `${contact.first_name} ${contact.last_name}`;
      results.push({ name, status: 'error' });
      skipped++;
    }
  }

  return {
    status: 200,
    body: {
      success: true,
      data: { imported, skipped, duplicates, results },
    },
  };
}

/**
 * Duplicate check handler
 */
export async function handleDuplicateCheck(
  linkedinUrl: string,
  searchByLinkedinUrl: SearchByLinkedinUrlFn
): Promise<{ status: number; body: any }> {
  if (!linkedinUrl) {
    return {
      status: 400,
      body: { success: false, error: 'linkedin_url parameter is required' },
    };
  }

  try {
    const result = await searchByLinkedinUrl(linkedinUrl);
    if (result && result.id) {
      return {
        status: 200,
        body: {
          exists: true,
          contact: {
            id: result.id,
            first_name: result.properties?.first_name,
            last_name: result.properties?.last_name,
          },
        },
      };
    }
    return { status: 200, body: { exists: false } };
  } catch (error) {
    logger.error('LinkedIn duplicate check error', {
      error: (error as Error).message,
      linkedinUrl,
    });
    return {
      status: 500,
      body: { success: false, error: 'Duplicate check failed' },
    };
  }
}

/**
 * CORS headers for Chrome extension
 */
function setCorsHeaders(res: ServerResponse, origin?: string): void {
  // Only allow Chrome extension origins (no http://localhost — too broad)
  if (origin && origin.startsWith('chrome-extension://')) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-PF-Token');
  res.setHeader('Access-Control-Max-Age', '86400');
}

/**
 * Validate the X-PF-Token header on an incoming request.
 * Returns true if the token is valid.
 */
function validateAuthToken(req: IncomingMessage): boolean {
  const token = req.headers['x-pf-token'];
  return typeof token === 'string' && token === sessionToken;
}

/**
 * Route LinkedIn API requests
 * Called from the extended OAuth callback server
 */
export interface LinkedinApiHandlers {
  createContact: CreateContactFn;
  searchByLinkedinUrl: SearchByLinkedinUrlFn;
  onContactImported?: (data: any) => void;
}

/**
 * Handle unauthenticated routes (health, auth, preflight).
 * Returns true if the request was handled, false if it should continue to authenticated routes.
 */
function handleUnauthenticatedRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string
): boolean {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    setCorsHeaders(res, origin);
    res.writeHead(204);
    res.end();
    return true;
  }

  setCorsHeaders(res, origin);

  // Health check — no auth required (used for connectivity probing)
  if (req.method === 'GET' && url.pathname === '/api/linkedin/health') {
    const result = handleHealthCheck();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(result));
    return true;
  }

  // Auth endpoint — returns session token (used by extension popup).
  // SECURITY NOTE: Origin header is browser-enforced only. Local processes can
  // spoof it to obtain the token. Acceptable risk for a localhost-only server;
  // the token still prevents drive-by browser attacks (CSRF). (SEC-OWASP-004)
  if (req.method === 'GET' && url.pathname === '/api/linkedin/auth') {
    if (!origin || !origin.startsWith('chrome-extension://')) {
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

export function routeLinkedinApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  handlers: LinkedinApiHandlers
): boolean {
  const origin = req.headers.origin || '';

  // Only handle /api/linkedin/* routes
  if (!url.pathname.startsWith('/api/linkedin/')) {
    return false;
  }

  // Try unauthenticated routes first (health, auth, preflight)
  if (handleUnauthenticatedRoute(req, res, url, origin)) {
    return true;
  }

  // All remaining routes require a valid X-PF-Token header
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

  if (req.method === 'POST' && url.pathname === '/api/linkedin/contact') {
    parseJsonBody(req)
      .then((body) =>
        handleContactImport(
          body,
          handlers.createContact,
          handlers.searchByLinkedinUrl
        )
      )
      .then((result) => {
        res.writeHead(result.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result.body));
        // Notify renderer of successful import
        if (
          result.status === 200 &&
          result.body?.data &&
          handlers.onContactImported
        ) {
          handlers.onContactImported(result.body.data);
        }
      })
      .catch((error) => {
        logger.error('LinkedIn contact route error', {
          error: (error as Error).message,
        });
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            success: false,
            error: (error as Error).message,
          })
        );
      });
    return true;
  }

  if (
    req.method === 'POST' &&
    url.pathname === '/api/linkedin/contacts/batch'
  ) {
    parseJsonBody(req)
      .then((body) =>
        handleBatchImport(
          body,
          handlers.createContact,
          handlers.searchByLinkedinUrl
        )
      )
      .then((result) => {
        res.writeHead(result.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result.body));
        // Notify renderer of batch import results
        if (
          result.status === 200 &&
          result.body?.data &&
          handlers.onContactImported
        ) {
          handlers.onContactImported(result.body.data);
        }
      })
      .catch((error) => {
        logger.error('LinkedIn batch route error', {
          error: (error as Error).message,
        });
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            success: false,
            error: (error as Error).message,
          })
        );
      });
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/linkedin/check') {
    const linkedinUrl = url.searchParams.get('linkedin_url') || '';
    handleDuplicateCheck(linkedinUrl, handlers.searchByLinkedinUrl)
      .then((result) => {
        res.writeHead(result.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result.body));
      })
      .catch((error) => {
        logger.error('LinkedIn check route error', {
          error: (error as Error).message,
        });
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Internal error' }));
      });
    return true;
  }

  // Unknown /api/linkedin/* route
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ success: false, error: 'Not found' }));
  return true;
}
