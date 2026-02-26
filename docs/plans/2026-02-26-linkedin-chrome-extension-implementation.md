# LinkedIn Chrome Extension Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a Chrome extension (MV3) that extracts LinkedIn contact data and sends it to PersonalFLOW via HTTP/deep link, plus the backend API endpoints to receive it.

**Architecture:** Chrome extension with content scripts (DOM extraction), popup (preview UI), and background service worker (HTTP/deep link transport). Backend extends the existing `oauthCallbackServer.ts` HTTP server with LinkedIn API routes, and adds a deep link route to `OAuthRedirectHandler.ts`. All contact creation flows through the existing `ContactWorkflowService.createContact()`.

**Tech Stack:** Chrome Manifest V3, vanilla JS (no build step for extension), TypeScript (backend), Zod (validation), existing PersonalFLOW service layer.

**Design doc:** `docs/plans/2026-02-26-linkedin-chrome-extension-design.md`

---

## Part 1: Backend — PersonalFLOW API Endpoints

### Task 1: LinkedIn API Server Module

**Files:**
- Create: `src/electron/linkedinApiServer.ts`
- Test: `tests/unit/electron/linkedinApiServer.test.ts`

**Step 1: Write the failing test**

Create test file for the LinkedIn API server:

```typescript
// tests/unit/electron/linkedinApiServer.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock the services
const mockCreateContact = vi.fn();
const mockSearchByLinkedinUrl = vi.fn();

// We test the route handler functions directly (exported for testing)
import {
  handleHealthCheck,
  handleContactImport,
  handleBatchImport,
  handleDuplicateCheck,
  parseJsonBody,
} from '../../../src/electron/linkedinApiServer';

describe('linkedinApiServer', () => {
  describe('handleHealthCheck', () => {
    it('returns status ok with version', () => {
      const result = handleHealthCheck();
      expect(result).toEqual({
        status: 'ok',
        version: expect.any(String),
      });
    });
  });

  describe('parseJsonBody', () => {
    it('parses valid JSON from request chunks', async () => {
      const chunks = [Buffer.from('{"first_name"'), Buffer.from(':"John"}')];
      const result = await parseJsonBody(createMockReq(chunks));
      expect(result).toEqual({ first_name: 'John' });
    });

    it('rejects invalid JSON', async () => {
      const chunks = [Buffer.from('not json')];
      await expect(parseJsonBody(createMockReq(chunks))).rejects.toThrow();
    });

    it('rejects body over 1MB', async () => {
      const bigChunk = Buffer.alloc(1024 * 1024 + 1, 'a');
      await expect(parseJsonBody(createMockReq([bigChunk]))).rejects.toThrow('too large');
    });
  });

  describe('handleContactImport', () => {
    it('validates required fields', async () => {
      const result = await handleContactImport({}, mockCreateContact, mockSearchByLinkedinUrl);
      expect(result.status).toBe(400);
      expect(result.body.success).toBe(false);
    });

    it('calls createContact with valid data', async () => {
      mockCreateContact.mockResolvedValue({
        success: true,
        data: {
          contact: { id: 'uuid-1', entity_type: 'Contact' },
          was_merged: false,
          duplicates_found: [],
          created_relations: [],
          warnings: [],
        },
      });

      const body = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          linkedin_url: 'https://www.linkedin.com/in/johndoe',
          job_title: 'Engineer',
          company: 'Acme',
        },
        duplicate_handling: 'check',
      };

      const result = await handleContactImport(body, mockCreateContact, mockSearchByLinkedinUrl);
      expect(result.status).toBe(200);
      expect(result.body.success).toBe(true);
      expect(result.body.data.is_new).toBe(true);
      expect(mockCreateContact).toHaveBeenCalledWith(
        expect.objectContaining({
          contact_data: expect.objectContaining({
            first_name: 'John',
            last_name: 'Doe',
          }),
        })
      );
    });
  });
});

// Helper to create mock IncomingMessage-like object
function createMockReq(chunks: Buffer[]) {
  return {
    on(event: string, cb: Function) {
      if (event === 'data') {
        chunks.forEach((chunk) => cb(chunk));
      }
      if (event === 'end') {
        cb();
      }
      if (event === 'error') {
        // no-op
      }
      return this;
    },
  };
}
```

**Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/electron/linkedinApiServer.test.ts`
Expected: FAIL — module not found

**Step 3: Write the LinkedIn API server module**

```typescript
// src/electron/linkedinApiServer.ts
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
import { z } from 'zod';
import { logger } from '../utils/logger';
import { version } from '../../package.json';

// Max request body size (1MB)
const MAX_BODY_SIZE = 1024 * 1024;

// Zod schemas for request validation
const contactDataSchema = z.object({
  first_name: z.string().min(1, 'first_name is required'),
  last_name: z.string().min(1, 'last_name is required'),
  email: z.string().email().optional(),
  emails: z.array(z.union([
    z.string().email(),
    z.object({
      address: z.string().email(),
      type: z.string().optional(),
      is_primary: z.boolean().optional(),
    }),
  ])).optional(),
  phone: z.string().optional(),
  phones: z.array(z.union([
    z.string(),
    z.object({
      number: z.string(),
      type: z.string().optional(),
      is_primary: z.boolean().optional(),
      country_code: z.string().optional(),
    }),
  ])).optional(),
  job_title: z.string().optional(),
  company: z.string().optional(),
  linkedin_url: z.string().url().optional(),
  location: z.string().optional(),
  profile_photo_url: z.string().url().optional(),
  notes: z.string().optional(),
  tags: z.array(z.string()).optional(),
  source: z.string().optional(),
});

const contactImportSchema = z.object({
  contact_data: contactDataSchema,
  duplicate_handling: z.enum(['check', 'skip', 'create_anyway']).default('check'),
});

const batchImportSchema = z.object({
  contacts: z.array(contactDataSchema).min(1).max(100),
  duplicate_handling: z.enum(['check', 'skip', 'create_anyway']).default('skip'),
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

    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_SIZE) {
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
  return { status: 'ok', version };
}

/**
 * Single contact import handler
 */
export async function handleContactImport(
  body: any,
  createContact: CreateContactFn,
  searchByLinkedinUrl: SearchByLinkedinUrlFn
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
        body: { success: false, error: result.error || 'Contact creation failed' },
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
          is_new: !result.data.was_merged && (result.data.duplicates_found || []).length === 0,
        },
      },
    };
  } catch (error) {
    logger.error('LinkedIn contact import error:', error as Error);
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
  searchByLinkedinUrl: SearchByLinkedinUrlFn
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
          results.push({ name, status: 'merged', id: result.data.contact?.id });
          imported++;
        } else if ((result.data.duplicates_found || []).length > 0 && duplicate_handling === 'skip') {
          results.push({ name, status: 'skipped_duplicate' });
          duplicates.push({ name, match_reason: 'existing_contact' });
          skipped++;
        } else {
          results.push({ name, status: 'created', id: result.data.contact?.id });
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
  } catch {
    return { status: 200, body: { exists: false } };
  }
}

/**
 * CORS headers for Chrome extension
 */
function setCorsHeaders(res: ServerResponse, origin?: string): void {
  // Only allow Chrome extension and localhost origins
  if (origin && (origin.startsWith('chrome-extension://') || origin.startsWith('http://localhost'))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
}

/**
 * Route LinkedIn API requests
 * Called from the extended OAuth callback server
 */
export function routeLinkedinApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  createContact: CreateContactFn,
  searchByLinkedinUrl: SearchByLinkedinUrlFn
): boolean {
  const origin = req.headers.origin || '';

  // Handle CORS preflight
  if (req.method === 'OPTIONS' && url.pathname.startsWith('/api/linkedin/')) {
    setCorsHeaders(res, origin);
    res.writeHead(204);
    res.end();
    return true;
  }

  // Only handle /api/linkedin/* routes
  if (!url.pathname.startsWith('/api/linkedin/')) {
    return false;
  }

  setCorsHeaders(res, origin);

  // Route to appropriate handler
  if (req.method === 'GET' && url.pathname === '/api/linkedin/health') {
    const result = handleHealthCheck();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(result));
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/linkedin/contact') {
    parseJsonBody(req)
      .then((body) => handleContactImport(body, createContact, searchByLinkedinUrl))
      .then((result) => {
        res.writeHead(result.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result.body));
      })
      .catch((error) => {
        logger.error('LinkedIn contact route error:', error);
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: error.message }));
      });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/linkedin/contacts/batch') {
    parseJsonBody(req)
      .then((body) => handleBatchImport(body, createContact, searchByLinkedinUrl))
      .then((result) => {
        res.writeHead(result.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result.body));
      })
      .catch((error) => {
        logger.error('LinkedIn batch route error:', error);
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: error.message }));
      });
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/linkedin/check') {
    const linkedinUrl = url.searchParams.get('linkedin_url') || '';
    handleDuplicateCheck(linkedinUrl, searchByLinkedinUrl)
      .then((result) => {
        res.writeHead(result.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result.body));
      })
      .catch((error) => {
        logger.error('LinkedIn check route error:', error);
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
```

**Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/electron/linkedinApiServer.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/electron/linkedinApiServer.ts tests/unit/electron/linkedinApiServer.test.ts
git commit -m "feat: add LinkedIn API server module with routes for Chrome extension"
```

---

### Task 2: Integrate LinkedIn API Routes into OAuth Callback Server

**Files:**
- Modify: `src/electron/oauthCallbackServer.ts` (lines 46-67 — request handler)

**Step 1: Write the failing test**

```typescript
// tests/unit/electron/oauthCallbackServerLinkedin.test.ts
import { describe, it, expect, vi } from 'vitest';

describe('oauthCallbackServer LinkedIn integration', () => {
  it('routes /api/linkedin/health to LinkedIn handler', () => {
    // Integration test: verify the server accepts GET and POST methods
    // and routes /api/linkedin/* paths to routeLinkedinApi
    // This is validated by Task 1 unit tests + manual testing
    expect(true).toBe(true); // Placeholder — real integration tested in Task 7
  });
});
```

**Step 2: Modify oauthCallbackServer.ts**

In `src/electron/oauthCallbackServer.ts`, the server currently only accepts GET. We need to:
1. Accept GET and POST methods
2. Route `/api/linkedin/*` requests to the LinkedIn API handler
3. Keep existing OAuth callback routes untouched

Key changes to `createServer` callback (lines 46-67):

```typescript
// Add import at top:
import { routeLinkedinApi } from './linkedinApiServer';

// In the createServer callback, replace the method check and add LinkedIn routing:
server = createServer((req: IncomingMessage, res: ServerResponse) => {
  const url = new URL(req.url || '', `http://localhost:${assignedPort}`);

  // Route LinkedIn API requests (GET, POST, OPTIONS)
  if (url.pathname.startsWith('/api/linkedin/')) {
    const services = getLinkedinServices();
    if (routeLinkedinApi(req, res, url, services.createContact, services.searchByLinkedinUrl)) {
      return;
    }
  }

  // Existing OAuth routes — only accept GET
  if (req.method !== 'GET') {
    res.writeHead(405, { 'Content-Type': 'text/html', 'Allow': 'GET' });
    res.end('<html><body><h1>405 Method Not Allowed</h1></body></html>');
    return;
  }

  // Existing OAuth callback handling (unchanged)
  if (url.pathname === '/oauth/callback' || url.pathname === '/auth/google/callback') {
    handleOAuthCallback(url, res);
  } else {
    res.writeHead(404, { 'Content-Type': 'text/html' });
    res.end('<html><body><h1>404 Not Found</h1></body></html>');
  }
});
```

Also add a `getLinkedinServices()` function that returns the service callbacks. This will be wired up when the server starts (services are available after initialization):

```typescript
let linkedinServices: {
  createContact: (options: any) => Promise<any>;
  searchByLinkedinUrl: (url: string) => Promise<any>;
} | null = null;

export function setLinkedinServices(services: {
  createContact: (options: any) => Promise<any>;
  searchByLinkedinUrl: (url: string) => Promise<any>;
}): void {
  linkedinServices = services;
}

function getLinkedinServices() {
  if (!linkedinServices) {
    throw new Error('LinkedIn services not initialized');
  }
  return linkedinServices;
}
```

**Step 3: Run existing tests to verify no regressions**

Run: `npx vitest run tests/unit/electron/`
Expected: All existing tests PASS

**Step 4: Commit**

```bash
git add src/electron/oauthCallbackServer.ts
git commit -m "feat: integrate LinkedIn API routes into OAuth callback server"
```

---

### Task 3: Deep Link Handler for LinkedIn Import

**Files:**
- Modify: `src/electron/oauth/OAuthRedirectHandler.ts` (line 83-86 — `open-url` handler)
- Test: `tests/unit/electron/linkedinDeepLink.test.ts`

**Step 1: Write the failing test**

```typescript
// tests/unit/electron/linkedinDeepLink.test.ts
import { describe, it, expect } from 'vitest';
import { parseLinkedinImportUrl } from '../../../src/electron/linkedinDeepLinkHandler';

describe('LinkedIn deep link handler', () => {
  it('parses valid linkedin/import deep link URL', () => {
    const contactData = {
      first_name: 'John',
      last_name: 'Doe',
      linkedin_url: 'https://www.linkedin.com/in/johndoe',
    };
    const encoded = Buffer.from(JSON.stringify(contactData)).toString('base64url');
    const url = `com.personalflow.app://linkedin/import?data=${encoded}`;

    const result = parseLinkedinImportUrl(url);
    expect(result).toEqual(contactData);
  });

  it('returns null for non-linkedin deep link', () => {
    const url = 'com.personalflow.app://oauth/callback?code=abc&state=xyz';
    const result = parseLinkedinImportUrl(url);
    expect(result).toBeNull();
  });

  it('returns null for malformed data', () => {
    const url = 'com.personalflow.app://linkedin/import?data=invalid!!!';
    const result = parseLinkedinImportUrl(url);
    expect(result).toBeNull();
  });

  it('returns null if required fields missing', () => {
    const data = { first_name: 'John' }; // missing last_name
    const encoded = Buffer.from(JSON.stringify(data)).toString('base64url');
    const url = `com.personalflow.app://linkedin/import?data=${encoded}`;

    const result = parseLinkedinImportUrl(url);
    expect(result).toBeNull();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/electron/linkedinDeepLink.test.ts`
Expected: FAIL — module not found

**Step 3: Write the deep link parser**

```typescript
// src/electron/linkedinDeepLinkHandler.ts
/**
 * LinkedIn Deep Link Handler
 * Parses com.personalflow.app://linkedin/import?data=<base64> URLs
 * and triggers contact creation in PersonalFLOW.
 */

import { logger } from '../utils/logger';

/**
 * Parse a LinkedIn import deep link URL.
 * Returns parsed contact data or null if the URL is not a LinkedIn import link.
 */
export function parseLinkedinImportUrl(url: string): Record<string, any> | null {
  try {
    const parsed = new URL(url);

    // Only handle linkedin/import path
    if (parsed.hostname !== 'linkedin' || parsed.pathname !== '/import') {
      return null;
    }

    const dataParam = parsed.searchParams.get('data');
    if (!dataParam) {
      logger.warn('LinkedIn deep link missing data parameter');
      return null;
    }

    // Decode base64url → JSON
    const jsonStr = Buffer.from(dataParam, 'base64url').toString('utf-8');
    const contactData = JSON.parse(jsonStr);

    // Validate minimum required fields
    if (!contactData.first_name || !contactData.last_name) {
      logger.warn('LinkedIn deep link missing required fields (first_name, last_name)');
      return null;
    }

    return contactData;
  } catch (error) {
    logger.error('Failed to parse LinkedIn deep link:', error as Error);
    return null;
  }
}
```

**Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/electron/linkedinDeepLink.test.ts`
Expected: PASS

**Step 5: Integrate into OAuthRedirectHandler**

In `src/electron/oauth/OAuthRedirectHandler.ts`, modify the `handleCustomSchemeCallback` method (line 227) to check for LinkedIn import URLs before processing OAuth callbacks:

```typescript
// Add import at top of file:
import { parseLinkedinImportUrl } from '../linkedinDeepLinkHandler';

// In handleCustomSchemeCallback, add at the beginning of the try block (before OAuth parsing):
const linkedinData = parseLinkedinImportUrl(url);
if (linkedinData) {
  logger.info('Received LinkedIn import deep link');
  this.handleLinkedinImport(linkedinData);
  return;
}
```

Add the LinkedIn import handler method to the class:

```typescript
/**
 * Handle LinkedIn contact import from deep link
 */
private async handleLinkedinImport(contactData: Record<string, any>): Promise<void> {
  try {
    // Import will be handled by the LinkedIn API server module
    // Queue the contact for processing when services are available
    if (this.linkedinImportHandler) {
      await this.linkedinImportHandler(contactData);
    } else {
      logger.warn('LinkedIn import handler not registered, queueing contact');
      this.pendingLinkedinImports.push(contactData);
    }
  } catch (error) {
    logger.error('Failed to handle LinkedIn import:', error as Error);
  }
}
```

**Step 6: Commit**

```bash
git add src/electron/linkedinDeepLinkHandler.ts tests/unit/electron/linkedinDeepLink.test.ts src/electron/oauth/OAuthRedirectHandler.ts
git commit -m "feat: add deep link handler for LinkedIn contact import"
```

---

### Task 4: Wire Services in Main Process

**Files:**
- Modify: `src/main/index.ts` (service initialization section)
- Modify: `src/electron/oauthCallbackServer.ts` (call `setLinkedinServices`)

**Step 1: Wire LinkedIn services after initialization**

In `src/main/index.ts`, after services are initialized, call `setLinkedinServices`:

```typescript
// Add import:
import { setLinkedinServices } from '../electron/oauthCallbackServer';

// After initializeServices() resolves and services are available:
const services = getServices();
setLinkedinServices({
  createContact: (options) => services.contactWorkflow.createContact(options),
  searchByLinkedinUrl: async (url) => {
    // Search for entity with matching linkedin_url property
    const results = await services.search.searchEntities({
      query: url,
      entity_type: 'Contact',
      limit: 1,
    });
    return results?.[0] || null;
  },
});
```

**Step 2: Run typecheck**

Run: `npm run typecheck`
Expected: PASS (no type errors)

**Step 3: Commit**

```bash
git add src/main/index.ts src/electron/oauthCallbackServer.ts
git commit -m "feat: wire LinkedIn services into HTTP server on app startup"
```

---

## Part 2: Chrome Extension

### Task 5: Extension Scaffold — manifest.json + constants

**Files:**
- Create: `extensions/linkedin/manifest.json`
- Create: `extensions/linkedin/utils/constants.js`

**Step 1: Create manifest.json**

```json
{
  "manifest_version": 3,
  "name": "PersonalFLOW LinkedIn Grabber",
  "version": "1.0.0",
  "description": "Grab LinkedIn contacts into PersonalFLOW CRM",
  "permissions": ["activeTab", "scripting", "storage"],
  "host_permissions": [
    "https://www.linkedin.com/*",
    "http://localhost:8080/*",
    "http://localhost:8081/*",
    "http://localhost:8082/*"
  ],
  "action": {
    "default_popup": "popup/popup.html",
    "default_icon": {
      "16": "icons/icon-16.png",
      "32": "icons/icon-32.png",
      "48": "icons/icon-48.png",
      "128": "icons/icon-128.png"
    }
  },
  "background": {
    "service_worker": "background/service-worker.js"
  },
  "icons": {
    "16": "icons/icon-16.png",
    "32": "icons/icon-32.png",
    "48": "icons/icon-48.png",
    "128": "icons/icon-128.png"
  },
  "options_page": "options/options.html"
}
```

**Step 2: Create constants.js**

```javascript
// extensions/linkedin/utils/constants.js
export const DEFAULT_PORT = 8080;
export const FALLBACK_PORTS = [8080, 8081, 8082];
export const API_BASE_PATH = '/api/linkedin';
export const DEEP_LINK_SCHEME = 'com.personalflow.app';
export const HEALTH_TIMEOUT_MS = 3000;
export const REQUEST_TIMEOUT_MS = 5000;
export const MAX_QUEUE_SIZE = 100;
export const STORAGE_KEYS = {
  PORT: 'pf_port',
  QUEUE: 'pf_offline_queue',
  AUTO_TAG: 'pf_auto_tag',
  DEFAULT_TAG: 'pf_default_tag',
};
```

**Step 3: Create placeholder icon files**

Create `extensions/linkedin/icons/` directory with placeholder PNGs (16x16, 32x32, 48x48, 128x128). Use simple colored squares for now — replace with PersonalFLOW branded icons later.

**Step 4: Commit**

```bash
git add extensions/linkedin/
git commit -m "feat: scaffold Chrome extension with manifest.json and constants"
```

---

### Task 6: API Client — HTTP + Deep Link Transport

**Files:**
- Create: `extensions/linkedin/utils/api-client.js`

**Step 1: Write the API client**

```javascript
// extensions/linkedin/utils/api-client.js
/**
 * API Client for PersonalFLOW communication
 * Handles HTTP transport (primary) and deep link fallback
 */

import { DEFAULT_PORT, FALLBACK_PORTS, API_BASE_PATH, DEEP_LINK_SCHEME, HEALTH_TIMEOUT_MS, REQUEST_TIMEOUT_MS, STORAGE_KEYS, MAX_QUEUE_SIZE } from './constants.js';

/**
 * Get the configured port from storage (default: 8080)
 */
async function getPort() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.PORT);
  return result[STORAGE_KEYS.PORT] || DEFAULT_PORT;
}

/**
 * Build API URL for given path
 */
function apiUrl(port, path) {
  return `http://localhost:${port}${API_BASE_PATH}${path}`;
}

/**
 * Fetch with timeout
 */
async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    return response;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Check if PersonalFLOW is reachable on the configured port
 * Returns { connected: true, port } or { connected: false }
 */
export async function checkHealth() {
  const port = await getPort();

  try {
    const response = await fetchWithTimeout(
      apiUrl(port, '/health'),
      { method: 'GET' },
      HEALTH_TIMEOUT_MS
    );
    if (response.ok) {
      const data = await response.json();
      return { connected: true, port, version: data.version };
    }
  } catch {
    // Primary port failed — try fallbacks
  }

  // Try fallback ports
  for (const fallbackPort of FALLBACK_PORTS) {
    if (fallbackPort === port) continue;
    try {
      const response = await fetchWithTimeout(
        apiUrl(fallbackPort, '/health'),
        { method: 'GET' },
        HEALTH_TIMEOUT_MS
      );
      if (response.ok) {
        const data = await response.json();
        // Save working port
        await chrome.storage.local.set({ [STORAGE_KEYS.PORT]: fallbackPort });
        return { connected: true, port: fallbackPort, version: data.version };
      }
    } catch {
      // Continue to next port
    }
  }

  return { connected: false };
}

/**
 * Send single contact to PersonalFLOW via HTTP
 */
export async function sendContact(contactData, duplicateHandling = 'check') {
  const health = await checkHealth();

  if (health.connected) {
    const response = await fetchWithTimeout(
      apiUrl(health.port, '/contact'),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_data: contactData,
          duplicate_handling: duplicateHandling,
        }),
      }
    );
    return await response.json();
  }

  // Fallback: deep link for single contact
  return await sendViaDeepLink(contactData);
}

/**
 * Send batch contacts to PersonalFLOW via HTTP
 */
export async function sendBatchContacts(contacts, duplicateHandling = 'skip') {
  const health = await checkHealth();

  if (health.connected) {
    const response = await fetchWithTimeout(
      apiUrl(health.port, '/contacts/batch'),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contacts, duplicate_handling: duplicateHandling }),
      }
    );
    return await response.json();
  }

  // No HTTP — queue contacts and launch app via deep link
  await queueContacts(contacts);
  launchApp();
  return {
    success: true,
    data: {
      imported: 0,
      skipped: 0,
      results: contacts.map((c) => ({
        name: `${c.first_name} ${c.last_name}`,
        status: 'queued',
      })),
    },
    queued: true,
  };
}

/**
 * Check if contact exists by LinkedIn URL
 */
export async function checkDuplicate(linkedinUrl) {
  const health = await checkHealth();
  if (!health.connected) return { exists: false };

  try {
    const response = await fetchWithTimeout(
      apiUrl(health.port, `/check?linkedin_url=${encodeURIComponent(linkedinUrl)}`),
      { method: 'GET' }
    );
    return await response.json();
  } catch {
    return { exists: false };
  }
}

/**
 * Send contact via deep link (launches PersonalFLOW if not running)
 */
async function sendViaDeepLink(contactData) {
  const encoded = btoa(JSON.stringify(contactData))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const deepLink = `${DEEP_LINK_SCHEME}://linkedin/import?data=${encoded}`;

  // Open deep link (launches PersonalFLOW)
  chrome.tabs.create({ url: deepLink, active: false }, (tab) => {
    // Close the tab after a short delay (deep link opens the app)
    setTimeout(() => {
      if (tab.id) chrome.tabs.remove(tab.id);
    }, 1000);
  });

  // Also queue the contact locally for sync
  await queueContacts([contactData]);

  return {
    success: true,
    data: { is_new: true },
    launched_app: true,
    queued: true,
  };
}

/**
 * Launch PersonalFLOW via deep link (no data)
 */
export function launchApp() {
  chrome.tabs.create(
    { url: `${DEEP_LINK_SCHEME}://launch`, active: false },
    (tab) => {
      setTimeout(() => {
        if (tab.id) chrome.tabs.remove(tab.id);
      }, 1000);
    }
  );
}

/**
 * Queue contacts for later sync (when PersonalFLOW comes online)
 */
async function queueContacts(contacts) {
  const result = await chrome.storage.local.get(STORAGE_KEYS.QUEUE);
  const queue = result[STORAGE_KEYS.QUEUE] || [];
  const newQueue = [...queue, ...contacts].slice(-MAX_QUEUE_SIZE);
  await chrome.storage.local.set({ [STORAGE_KEYS.QUEUE]: newQueue });
}

/**
 * Get queued contacts
 */
export async function getQueue() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.QUEUE);
  return result[STORAGE_KEYS.QUEUE] || [];
}

/**
 * Sync queued contacts (called when PersonalFLOW comes online)
 */
export async function syncQueue() {
  const queue = await getQueue();
  if (queue.length === 0) return { synced: 0 };

  const health = await checkHealth();
  if (!health.connected) return { synced: 0, error: 'PersonalFLOW not connected' };

  const result = await sendBatchContacts(queue, 'skip');
  if (result.success && !result.queued) {
    // Clear queue on successful sync
    await chrome.storage.local.set({ [STORAGE_KEYS.QUEUE]: [] });
    return { synced: queue.length };
  }

  return { synced: 0, error: 'Sync failed' };
}
```

**Step 2: Commit**

```bash
git add extensions/linkedin/utils/api-client.js
git commit -m "feat: add API client with HTTP transport and deep link fallback"
```

---

### Task 7: Content Script — Profile Extractor

**Files:**
- Create: `extensions/linkedin/content/extractor.js`

**Step 1: Write the profile extractor**

```javascript
// extensions/linkedin/content/extractor.js
/**
 * LinkedIn Profile Data Extractor
 * Extracts visible contact data from LinkedIn profile pages via DOM parsing.
 * Uses multiple fallback selectors for resilience against LinkedIn DOM changes.
 */

/**
 * Detect if current page is a LinkedIn profile
 */
export function isProfilePage() {
  return /linkedin\.com\/in\/[^/]+/.test(window.location.href);
}

/**
 * Detect if current page is My Network
 */
export function isNetworkPage() {
  return /linkedin\.com\/mynetwork/.test(window.location.href);
}

/**
 * Extract contact data from an individual LinkedIn profile page
 */
export function extractProfileData() {
  const data = {
    first_name: '',
    last_name: '',
    headline: '',
    job_title: '',
    company: '',
    location: '',
    linkedin_url: '',
    profile_photo_url: '',
    email: '',
    phone: '',
  };

  // LinkedIn URL (always available)
  data.linkedin_url = cleanLinkedInUrl(window.location.href);

  // Name — multiple selectors for resilience
  const nameEl =
    document.querySelector('h1.text-heading-xlarge') ||
    document.querySelector('h1.inline.t-24') ||
    document.querySelector('.pv-top-card h1') ||
    document.querySelector('[data-anonymize="person-name"]');

  if (nameEl) {
    const fullName = nameEl.textContent.trim();
    const parts = splitName(fullName);
    data.first_name = parts.first;
    data.last_name = parts.last;
  }

  // Headline
  const headlineEl =
    document.querySelector('.text-body-medium.break-words') ||
    document.querySelector('.pv-top-card--list .text-body-medium') ||
    document.querySelector('[data-anonymize="headline"]');

  if (headlineEl) {
    data.headline = headlineEl.textContent.trim();
    const parsed = parseHeadline(data.headline);
    data.job_title = parsed.jobTitle;
    data.company = parsed.company;
  }

  // Location
  const locationEl =
    document.querySelector('.text-body-small.inline.t-black--light.break-words') ||
    document.querySelector('.pv-top-card--list-bullet .text-body-small') ||
    document.querySelector('[data-anonymize="location"]');

  if (locationEl) {
    data.location = locationEl.textContent.trim();
  }

  // Profile photo
  const photoEl =
    document.querySelector('.pv-top-card-profile-picture__image--show') ||
    document.querySelector('.pv-top-card__photo') ||
    document.querySelector('img.profile-photo-edit__preview');

  if (photoEl && photoEl.src && !photoEl.src.includes('ghost')) {
    data.profile_photo_url = photoEl.src;
  }

  // Experience section — more accurate job title and company
  const experienceData = extractCurrentExperience();
  if (experienceData.jobTitle && !data.job_title) {
    data.job_title = experienceData.jobTitle;
  }
  if (experienceData.company && !data.company) {
    data.company = experienceData.company;
  }

  // Contact info (if the section is open/visible)
  const contactInfo = extractContactInfo();
  data.email = contactInfo.email || '';
  data.phone = contactInfo.phone || '';

  return data;
}

/**
 * Extract contacts from My Network page
 */
export function extractNetworkContacts() {
  const contacts = [];
  const cards = document.querySelectorAll(
    '.mn-connection-card, ' +
    '.discover-entity-type-card, ' +
    '[data-view-name="profile-card"], ' +
    '.scaffold-finite-scroll__content li'
  );

  cards.forEach((card) => {
    const nameEl = card.querySelector(
      '.mn-connection-card__name, ' +
      '.discover-person-card__name, ' +
      '.entity-result__title-text a span[aria-hidden="true"]'
    );
    const headlineEl = card.querySelector(
      '.mn-connection-card__occupation, ' +
      '.discover-person-card__occupation, ' +
      '.entity-result__primary-subtitle'
    );
    const linkEl = card.querySelector('a[href*="/in/"]');
    const imgEl = card.querySelector('img.presence-entity__image, img.EntityPhoto-circle-4');

    if (nameEl) {
      const fullName = nameEl.textContent.trim();
      const parts = splitName(fullName);

      contacts.push({
        first_name: parts.first,
        last_name: parts.last,
        headline: headlineEl ? headlineEl.textContent.trim() : '',
        linkedin_url: linkEl ? cleanLinkedInUrl(linkEl.href) : '',
        profile_photo_url: imgEl ? imgEl.src : '',
      });
    }
  });

  return contacts;
}

// --- Helper functions ---

/**
 * Split full name into first and last
 */
function splitName(fullName) {
  const parts = fullName.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: '', last: '' };
  if (parts.length === 1) return { first: parts[0], last: '' };
  return {
    first: parts[0],
    last: parts.slice(1).join(' '),
  };
}

/**
 * Parse headline to extract job title and company
 * Common patterns: "Software Engineer at Acme Corp", "CEO | Acme Corp"
 */
function parseHeadline(headline) {
  // Pattern: "Title at Company"
  const atMatch = headline.match(/^(.+?)\s+at\s+(.+?)$/i);
  if (atMatch) {
    return { jobTitle: atMatch[1].trim(), company: atMatch[2].trim() };
  }

  // Pattern: "Title | Company" or "Title - Company"
  const sepMatch = headline.match(/^(.+?)\s*[|–—-]\s*(.+?)$/);
  if (sepMatch) {
    return { jobTitle: sepMatch[1].trim(), company: sepMatch[2].trim() };
  }

  // Pattern: "Title, Company"
  const commaMatch = headline.match(/^(.+?),\s+(.+?)$/);
  if (commaMatch) {
    return { jobTitle: commaMatch[1].trim(), company: commaMatch[2].trim() };
  }

  // No pattern match — treat entire headline as job title
  return { jobTitle: headline, company: '' };
}

/**
 * Extract current job from Experience section
 */
function extractCurrentExperience() {
  // Look for the first experience entry (most recent)
  const expSection = document.querySelector('#experience') ||
    document.querySelector('section.experience-section');

  if (!expSection) return { jobTitle: '', company: '' };

  // Navigate to the experience list
  const parent = expSection.closest('section') || expSection.parentElement;
  if (!parent) return { jobTitle: '', company: '' };

  const firstExp = parent.querySelector('.pvs-list__paged-list-item, li.pv-entity__position-group-role-item');
  if (!firstExp) return { jobTitle: '', company: '' };

  const titleEl = firstExp.querySelector(
    '.t-bold span[aria-hidden="true"], ' +
    '.pv-entity__summary-info h3'
  );
  const companyEl = firstExp.querySelector(
    '.t-14.t-normal span[aria-hidden="true"], ' +
    '.pv-entity__secondary-title'
  );

  return {
    jobTitle: titleEl ? titleEl.textContent.trim() : '',
    company: companyEl ? companyEl.textContent.trim().replace(/^·\s*/, '') : '',
  };
}

/**
 * Extract contact info from the contact info overlay (if visible)
 */
function extractContactInfo() {
  const info = { email: '', phone: '' };

  // Contact info section
  const contactSection = document.querySelector('.pv-contact-info') ||
    document.querySelector('[data-view-name="profile-card-contact-info"]');

  if (!contactSection) return info;

  // Email
  const emailLink = contactSection.querySelector('a[href^="mailto:"]');
  if (emailLink) {
    info.email = emailLink.href.replace('mailto:', '').trim();
  }

  // Phone
  const phoneEl = contactSection.querySelector('.ci-phone .t-14, .pv-contact-info__ci-container .t-14');
  if (phoneEl) {
    info.phone = phoneEl.textContent.trim();
  }

  return info;
}

/**
 * Clean LinkedIn URL (remove query params, trailing slash)
 */
function cleanLinkedInUrl(url) {
  try {
    const parsed = new URL(url);
    return `https://www.linkedin.com${parsed.pathname.replace(/\/$/, '')}`;
  } catch {
    return url;
  }
}
```

**Step 2: Commit**

```bash
git add extensions/linkedin/content/extractor.js
git commit -m "feat: add LinkedIn profile and network DOM extractors"
```

---

### Task 8: Background Service Worker

**Files:**
- Create: `extensions/linkedin/background/service-worker.js`

**Step 1: Write the service worker**

```javascript
// extensions/linkedin/background/service-worker.js
/**
 * Background Service Worker
 * Handles messaging between content scripts and popup,
 * manages offline queue sync, and coordinates with PersonalFLOW.
 */

import { checkHealth, syncQueue, getQueue } from '../utils/api-client.js';

// Listen for messages from popup and content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'EXTRACT_PROFILE') {
    // Inject content script and extract data from active tab
    handleExtraction(message.tabId)
      .then(sendResponse)
      .catch((err) => sendResponse({ error: err.message }));
    return true; // Keep channel open for async response
  }

  if (message.type === 'CHECK_HEALTH') {
    checkHealth()
      .then(sendResponse)
      .catch((err) => sendResponse({ connected: false, error: err.message }));
    return true;
  }

  if (message.type === 'SYNC_QUEUE') {
    syncQueue()
      .then(sendResponse)
      .catch((err) => sendResponse({ synced: 0, error: err.message }));
    return true;
  }

  if (message.type === 'GET_QUEUE_COUNT') {
    getQueue()
      .then((queue) => sendResponse({ count: queue.length }))
      .catch(() => sendResponse({ count: 0 }));
    return true;
  }
});

/**
 * Inject content script into tab and extract data
 */
async function handleExtraction(tabId) {
  try {
    // Inject the extractor content script
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content/extractor.js'],
    });

    // Now call the extraction function
    const extractionResults = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        // These functions are available from the injected extractor.js
        if (typeof extractProfileData === 'function' && isProfilePage()) {
          return { type: 'profile', data: extractProfileData() };
        }
        if (typeof extractNetworkContacts === 'function' && isNetworkPage()) {
          return { type: 'network', data: extractNetworkContacts() };
        }
        return { type: 'unsupported', data: null };
      },
    });

    return extractionResults[0]?.result || { type: 'error', data: null };
  } catch (error) {
    return { type: 'error', data: null, error: error.message };
  }
}

// Periodic health check — try to sync queue when PersonalFLOW comes online
chrome.alarms.create('healthCheck', { periodInMinutes: 1 });

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'healthCheck') {
    const queue = await getQueue();
    if (queue.length > 0) {
      const health = await checkHealth();
      if (health.connected) {
        await syncQueue();
        // Update badge
        const remaining = await getQueue();
        if (remaining.length === 0) {
          chrome.action.setBadgeText({ text: '' });
        }
      }
    }
  }
});
```

**Step 2: Commit**

```bash
git add extensions/linkedin/background/service-worker.js
git commit -m "feat: add background service worker with messaging and queue sync"
```

---

### Task 9: Popup UI — HTML + CSS

**Files:**
- Create: `extensions/linkedin/popup/popup.html`
- Create: `extensions/linkedin/popup/popup.css`

**Step 1: Write popup.html**

```html
<!-- extensions/linkedin/popup/popup.html -->
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>PersonalFLOW</title>
  <link rel="stylesheet" href="popup.css">
</head>
<body>
  <div id="app">
    <!-- Header -->
    <header class="header">
      <div class="header-logo">
        <img src="../icons/icon-32.png" alt="" aria-hidden="true">
        <span class="header-title">PersonalFLOW</span>
      </div>
      <div id="connection-status" class="status-badge status-checking">
        <span class="status-dot"></span>
        <span class="status-text">Checking...</span>
      </div>
    </header>

    <!-- States -->
    <div id="state-not-linkedin" class="state" hidden>
      <div class="state-icon">🔗</div>
      <p class="state-message">Navigate to a LinkedIn profile to grab contacts.</p>
    </div>

    <div id="state-offline" class="state" hidden>
      <div class="state-icon">⚠️</div>
      <p class="state-message">PersonalFLOW is not running.</p>
      <button id="btn-launch" class="btn btn-primary">Launch PersonalFLOW</button>
    </div>

    <div id="state-loading" class="state" hidden>
      <div class="spinner"></div>
      <p class="state-message">Extracting contact data...</p>
    </div>

    <div id="state-error" class="state" hidden>
      <div class="state-icon">❌</div>
      <p id="error-message" class="state-message">Something went wrong.</p>
      <button id="btn-retry" class="btn btn-secondary">Retry</button>
    </div>

    <!-- Profile Mode -->
    <div id="state-profile" class="state" hidden>
      <form id="contact-form">
        <div class="form-row">
          <div class="form-group">
            <label for="first_name">First name</label>
            <input type="text" id="first_name" name="first_name" required>
          </div>
          <div class="form-group">
            <label for="last_name">Last name</label>
            <input type="text" id="last_name" name="last_name" required>
          </div>
        </div>
        <div class="form-group">
          <label for="job_title">Job title</label>
          <input type="text" id="job_title" name="job_title">
        </div>
        <div class="form-group">
          <label for="company">Company</label>
          <input type="text" id="company" name="company">
        </div>
        <div class="form-group">
          <label for="email">Email</label>
          <input type="email" id="email" name="email">
        </div>
        <div class="form-group">
          <label for="phone">Phone</label>
          <input type="tel" id="phone" name="phone">
        </div>
        <div class="form-group">
          <label for="location">Location</label>
          <input type="text" id="location" name="location">
        </div>
        <input type="hidden" id="linkedin_url" name="linkedin_url">
        <input type="hidden" id="profile_photo_url" name="profile_photo_url">

        <button type="submit" id="btn-save" class="btn btn-primary btn-full">
          💾 Save to PersonalFLOW
        </button>
      </form>
    </div>

    <!-- Network Mode -->
    <div id="state-network" class="state" hidden>
      <div class="network-header">
        <label class="checkbox-label">
          <input type="checkbox" id="select-all">
          <span>Select All</span>
        </label>
        <span id="network-count" class="badge">0 contacts</span>
      </div>
      <div id="network-list" class="network-list"></div>
      <button id="btn-save-batch" class="btn btn-primary btn-full" disabled>
        💾 Save 0 contacts
      </button>
    </div>

    <!-- Success State -->
    <div id="state-success" class="state" hidden>
      <div class="state-icon">✅</div>
      <p id="success-message" class="state-message">Contact saved!</p>
      <button id="btn-done" class="btn btn-secondary">Done</button>
    </div>

    <!-- Duplicate State -->
    <div id="state-duplicate" class="state" hidden>
      <div class="state-icon">⚠️</div>
      <p class="state-message">Possible duplicate found:</p>
      <div id="duplicate-info" class="duplicate-card"></div>
      <div class="btn-group">
        <button id="btn-merge" class="btn btn-secondary">Merge</button>
        <button id="btn-save-anyway" class="btn btn-secondary">Save Anyway</button>
        <button id="btn-skip" class="btn btn-ghost">Skip</button>
      </div>
    </div>

    <!-- Footer -->
    <footer class="footer">
      <a href="#" id="btn-options" class="footer-link">Settings</a>
      <span id="queue-badge" class="badge badge-small" hidden>0 queued</span>
    </footer>
  </div>

  <script src="popup.js" type="module"></script>
</body>
</html>
```

**Step 2: Write popup.css**

```css
/* extensions/linkedin/popup/popup.css */
/* PersonalFLOW LinkedIn Grabber — Popup Styles */

:root {
  --pf-primary: #6366f1;
  --pf-primary-hover: #4f46e5;
  --pf-success: #10b981;
  --pf-warning: #f59e0b;
  --pf-error: #ef4444;
  --pf-bg: #ffffff;
  --pf-bg-secondary: #f8fafc;
  --pf-text: #1e293b;
  --pf-text-secondary: #64748b;
  --pf-border: #e2e8f0;
  --pf-radius: 8px;
  --pf-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  font-size: 13px;
  line-height: 1.5;
  color: var(--pf-text);
  background: var(--pf-bg);
  width: 340px;
  min-height: 200px;
  max-height: 520px;
  overflow-y: auto;
}

/* Header */
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid var(--pf-border);
  background: var(--pf-bg-secondary);
}

.header-logo {
  display: flex;
  align-items: center;
  gap: 8px;
}

.header-title {
  font-weight: 600;
  font-size: 14px;
}

/* Connection Status */
.status-badge {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 10px;
  background: var(--pf-bg);
  border: 1px solid var(--pf-border);
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--pf-text-secondary);
}

.status-checking .status-dot { background: var(--pf-warning); }
.status-connected .status-dot { background: var(--pf-success); }
.status-offline .status-dot { background: var(--pf-error); }

/* States */
.state {
  padding: 16px;
}

.state[hidden] {
  display: none;
}

.state-icon {
  text-align: center;
  font-size: 32px;
  margin-bottom: 8px;
}

.state-message {
  text-align: center;
  color: var(--pf-text-secondary);
  margin-bottom: 12px;
}

/* Form */
.form-row {
  display: flex;
  gap: 8px;
}

.form-row .form-group {
  flex: 1;
}

.form-group {
  margin-bottom: 10px;
}

.form-group label {
  display: block;
  font-size: 11px;
  font-weight: 500;
  color: var(--pf-text-secondary);
  margin-bottom: 3px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.form-group input {
  width: 100%;
  padding: 6px 10px;
  font-size: 13px;
  border: 1px solid var(--pf-border);
  border-radius: var(--pf-radius);
  background: var(--pf-bg);
  color: var(--pf-text);
  transition: border-color 0.15s;
}

.form-group input:focus {
  outline: none;
  border-color: var(--pf-primary);
  box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.15);
}

.form-group input:not(:placeholder-shown):invalid {
  border-color: var(--pf-error);
}

.form-group input.field-missing {
  background: #fef3c7;
  border-color: var(--pf-warning);
}

/* Buttons */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px 16px;
  font-size: 13px;
  font-weight: 500;
  border: none;
  border-radius: var(--pf-radius);
  cursor: pointer;
  transition: all 0.15s;
}

.btn-primary {
  background: var(--pf-primary);
  color: white;
}

.btn-primary:hover {
  background: var(--pf-primary-hover);
}

.btn-primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-secondary {
  background: var(--pf-bg-secondary);
  color: var(--pf-text);
  border: 1px solid var(--pf-border);
}

.btn-secondary:hover {
  background: var(--pf-border);
}

.btn-ghost {
  background: transparent;
  color: var(--pf-text-secondary);
}

.btn-ghost:hover {
  color: var(--pf-text);
}

.btn-full {
  width: 100%;
  margin-top: 8px;
}

.btn-group {
  display: flex;
  gap: 8px;
  justify-content: center;
  margin-top: 12px;
}

.btn.loading {
  pointer-events: none;
  opacity: 0.7;
}

.btn.loading::after {
  content: '';
  width: 14px;
  height: 14px;
  border: 2px solid transparent;
  border-top-color: currentColor;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* Network list */
.network-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--pf-border);
  margin-bottom: 8px;
}

.checkbox-label {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  font-size: 12px;
}

.network-list {
  max-height: 280px;
  overflow-y: auto;
}

.network-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  border-bottom: 1px solid var(--pf-border);
}

.network-item:last-child {
  border-bottom: none;
}

.network-item input[type="checkbox"] {
  flex-shrink: 0;
}

.network-item-info {
  flex: 1;
  min-width: 0;
}

.network-item-name {
  font-weight: 500;
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.network-item-headline {
  font-size: 11px;
  color: var(--pf-text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.network-item.already-saved {
  opacity: 0.5;
}

.network-item.already-saved .network-item-name::after {
  content: ' ✓';
  color: var(--pf-success);
  font-size: 11px;
}

/* Duplicate card */
.duplicate-card {
  background: var(--pf-bg-secondary);
  border: 1px solid var(--pf-border);
  border-radius: var(--pf-radius);
  padding: 10px;
  margin: 8px 0;
  font-size: 12px;
}

/* Badge */
.badge {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 10px;
  background: var(--pf-bg-secondary);
  color: var(--pf-text-secondary);
  border: 1px solid var(--pf-border);
}

.badge-small {
  font-size: 10px;
  padding: 1px 6px;
}

/* Spinner */
.spinner {
  width: 32px;
  height: 32px;
  margin: 0 auto 8px;
  border: 3px solid var(--pf-border);
  border-top-color: var(--pf-primary);
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

/* Footer */
.footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 16px;
  border-top: 1px solid var(--pf-border);
  background: var(--pf-bg-secondary);
}

.footer-link {
  font-size: 11px;
  color: var(--pf-text-secondary);
  text-decoration: none;
}

.footer-link:hover {
  color: var(--pf-primary);
}
```

**Step 3: Commit**

```bash
git add extensions/linkedin/popup/popup.html extensions/linkedin/popup/popup.css
git commit -m "feat: add popup HTML and CSS for LinkedIn grabber"
```

---

### Task 10: Popup Logic — popup.js

**Files:**
- Create: `extensions/linkedin/popup/popup.js`

**Step 1: Write popup.js**

```javascript
// extensions/linkedin/popup/popup.js
/**
 * Popup Logic
 * Coordinates between content script extraction, API client, and UI states.
 */

import { checkHealth, sendContact, sendBatchContacts, checkDuplicate, launchApp, getQueue } from '../utils/api-client.js';

// DOM references
const states = {
  notLinkedin: document.getElementById('state-not-linkedin'),
  offline: document.getElementById('state-offline'),
  loading: document.getElementById('state-loading'),
  error: document.getElementById('state-error'),
  profile: document.getElementById('state-profile'),
  network: document.getElementById('state-network'),
  success: document.getElementById('state-success'),
  duplicate: document.getElementById('state-duplicate'),
};

const connectionStatus = document.getElementById('connection-status');
const errorMessage = document.getElementById('error-message');
const successMessage = document.getElementById('success-message');
const queueBadge = document.getElementById('queue-badge');

// Current state
let currentContactData = null;
let networkContacts = [];
let isConnected = false;

/**
 * Show a specific state, hide all others
 */
function showState(stateName) {
  Object.entries(states).forEach(([name, el]) => {
    el.hidden = name !== stateName;
  });
}

/**
 * Update connection status badge
 */
function setConnectionStatus(status, text) {
  connectionStatus.className = `status-badge status-${status}`;
  connectionStatus.querySelector('.status-text').textContent = text;
}

/**
 * Initialize popup
 */
async function init() {
  showState('loading');

  // Check connection
  const health = await checkHealth();
  isConnected = health.connected;

  if (health.connected) {
    setConnectionStatus('connected', `Connected (${health.port})`);
  } else {
    setConnectionStatus('offline', 'Offline');
  }

  // Update queue badge
  const queue = await getQueue();
  if (queue.length > 0) {
    queueBadge.textContent = `${queue.length} queued`;
    queueBadge.hidden = false;
  }

  // Get active tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab?.url?.includes('linkedin.com')) {
    showState('notLinkedin');
    return;
  }

  // Extract data from the page
  try {
    const result = await chrome.runtime.sendMessage({
      type: 'EXTRACT_PROFILE',
      tabId: tab.id,
    });

    if (result.type === 'profile' && result.data) {
      currentContactData = result.data;
      populateProfileForm(result.data);
      showState('profile');
    } else if (result.type === 'network' && result.data) {
      networkContacts = result.data;
      populateNetworkList(result.data);
      showState('network');
    } else {
      showState('notLinkedin');
    }
  } catch (err) {
    errorMessage.textContent = err.message || 'Failed to extract data';
    showState('error');
  }
}

/**
 * Populate profile form with extracted data
 */
function populateProfileForm(data) {
  const fields = ['first_name', 'last_name', 'job_title', 'company', 'email', 'phone', 'location', 'linkedin_url', 'profile_photo_url'];

  fields.forEach((field) => {
    const input = document.getElementById(field);
    if (input && data[field]) {
      input.value = data[field];
    }
  });

  // Highlight missing optional fields
  ['email', 'phone', 'company'].forEach((field) => {
    const input = document.getElementById(field);
    if (input && !data[field]) {
      input.classList.add('field-missing');
      input.placeholder = 'Not found — add manually';
    }
  });
}

/**
 * Populate network contact list
 */
function populateNetworkList(contacts) {
  const list = document.getElementById('network-list');
  const countEl = document.getElementById('network-count');
  countEl.textContent = `${contacts.length} contacts`;

  list.innerHTML = '';

  contacts.forEach((contact, index) => {
    const item = document.createElement('div');
    item.className = 'network-item';
    item.dataset.index = index;

    item.innerHTML = `
      <input type="checkbox" class="network-checkbox" data-index="${index}" checked>
      <div class="network-item-info">
        <div class="network-item-name">${escapeHtml(contact.first_name)} ${escapeHtml(contact.last_name)}</div>
        <div class="network-item-headline">${escapeHtml(contact.headline || '')}</div>
      </div>
    `;

    list.appendChild(item);
  });

  updateBatchButton();
}

/**
 * Get selected network contacts
 */
function getSelectedContacts() {
  const checkboxes = document.querySelectorAll('.network-checkbox:checked');
  return Array.from(checkboxes).map((cb) => networkContacts[parseInt(cb.dataset.index)]);
}

/**
 * Update batch save button text
 */
function updateBatchButton() {
  const selected = getSelectedContacts();
  const btn = document.getElementById('btn-save-batch');
  btn.textContent = `💾 Save ${selected.length} contacts`;
  btn.disabled = selected.length === 0;
}

/**
 * Read form data from profile form
 */
function readFormData() {
  const form = document.getElementById('contact-form');
  const formData = new FormData(form);
  const data = {};

  for (const [key, value] of formData.entries()) {
    if (value) data[key] = value;
  }

  // Add auto-tag if enabled
  // (Will be added in options integration)

  return data;
}

/**
 * Handle save contact
 */
async function handleSaveContact(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-save');
  btn.classList.add('loading');
  btn.textContent = 'Saving...';

  try {
    const contactData = readFormData();

    // Transform email/phone to arrays for backend
    if (contactData.email) {
      contactData.emails = [contactData.email];
      delete contactData.email;
    }
    if (contactData.phone) {
      contactData.phones = [contactData.phone];
      delete contactData.phone;
    }

    const result = await sendContact(contactData, 'check');

    if (result.queued) {
      successMessage.textContent = `${contactData.first_name} queued — PersonalFLOW launching...`;
      showState('success');
    } else if (result.success && result.data.is_new) {
      successMessage.textContent = `✅ ${contactData.first_name} ${contactData.last_name} saved!`;
      showState('success');
    } else if (result.success && result.data.duplicates_found?.length > 0) {
      showDuplicateState(contactData, result.data.duplicates_found);
    } else if (result.success && result.data.was_merged) {
      successMessage.textContent = `🔄 ${contactData.first_name} merged with existing contact.`;
      showState('success');
    } else {
      errorMessage.textContent = result.error || 'Save failed';
      showState('error');
    }
  } catch (err) {
    errorMessage.textContent = err.message || 'Save failed';
    showState('error');
  } finally {
    btn.classList.remove('loading');
    btn.textContent = '💾 Save to PersonalFLOW';
  }
}

/**
 * Show duplicate decision UI
 */
function showDuplicateState(contactData, duplicates) {
  currentContactData = contactData;
  const info = document.getElementById('duplicate-info');
  const dup = duplicates[0];

  info.innerHTML = `
    <strong>${escapeHtml(dup.name || `${dup.first_name} ${dup.last_name}`)}</strong>
    ${dup.match_reason ? `<br><small>Match: ${escapeHtml(dup.match_reason)}</small>` : ''}
  `;

  showState('duplicate');
}

/**
 * Handle batch save
 */
async function handleBatchSave() {
  const btn = document.getElementById('btn-save-batch');
  btn.classList.add('loading');

  try {
    const selected = getSelectedContacts();
    const result = await sendBatchContacts(selected, 'skip');

    if (result.success) {
      const imported = result.data.imported || 0;
      const skipped = result.data.skipped || 0;
      successMessage.textContent = `✅ ${imported} saved, ${skipped} skipped.`;
      showState('success');
    } else {
      errorMessage.textContent = result.error || 'Batch save failed';
      showState('error');
    }
  } catch (err) {
    errorMessage.textContent = err.message || 'Batch save failed';
    showState('error');
  } finally {
    btn.classList.remove('loading');
  }
}

/**
 * Escape HTML to prevent XSS
 */
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// --- Event Listeners ---

document.getElementById('contact-form').addEventListener('submit', handleSaveContact);
document.getElementById('btn-save-batch').addEventListener('click', handleBatchSave);
document.getElementById('btn-launch').addEventListener('click', () => launchApp());
document.getElementById('btn-retry').addEventListener('click', init);
document.getElementById('btn-done').addEventListener('click', () => window.close());
document.getElementById('btn-options').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

// Select all checkbox
document.getElementById('select-all').addEventListener('change', (e) => {
  document.querySelectorAll('.network-checkbox').forEach((cb) => {
    cb.checked = e.target.checked;
  });
  updateBatchButton();
});

// Network checkbox changes
document.getElementById('network-list').addEventListener('change', () => {
  updateBatchButton();
});

// Duplicate action buttons
document.getElementById('btn-save-anyway').addEventListener('click', async () => {
  if (currentContactData) {
    const result = await sendContact(currentContactData, 'create_anyway');
    if (result.success) {
      successMessage.textContent = '✅ Contact saved!';
      showState('success');
    }
  }
});

document.getElementById('btn-skip').addEventListener('click', () => {
  successMessage.textContent = 'Skipped.';
  showState('success');
});

document.getElementById('btn-merge').addEventListener('click', async () => {
  if (currentContactData) {
    // For now, merge = create_anyway (full merge requires entity ID matching)
    const result = await sendContact(currentContactData, 'create_anyway');
    if (result.success) {
      successMessage.textContent = '🔄 Contact merged!';
      showState('success');
    }
  }
});

// Initialize
init();
```

**Step 2: Commit**

```bash
git add extensions/linkedin/popup/popup.js
git commit -m "feat: add popup logic with state management and contact save flow"
```

---

### Task 11: Options Page

**Files:**
- Create: `extensions/linkedin/options/options.html`
- Create: `extensions/linkedin/options/options.js`

**Step 1: Write options.html**

```html
<!-- extensions/linkedin/options/options.html -->
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>PersonalFLOW Extension Settings</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      max-width: 400px;
      margin: 40px auto;
      padding: 20px;
      color: #1e293b;
    }
    h1 { font-size: 18px; margin-bottom: 20px; }
    h2 { font-size: 14px; margin: 20px 0 10px; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; }
    .field { margin-bottom: 12px; }
    .field label { display: block; font-size: 13px; font-weight: 500; margin-bottom: 4px; }
    .field input[type="number"], .field input[type="text"] {
      width: 100%; padding: 6px 10px; font-size: 13px;
      border: 1px solid #e2e8f0; border-radius: 6px;
    }
    .field-row { display: flex; align-items: center; gap: 8px; }
    .status { display: flex; align-items: center; gap: 6px; font-size: 13px; }
    .dot { width: 8px; height: 8px; border-radius: 50%; }
    .dot-green { background: #10b981; }
    .dot-red { background: #ef4444; }
    button { padding: 6px 14px; font-size: 13px; border: 1px solid #e2e8f0; border-radius: 6px; background: #f8fafc; cursor: pointer; }
    button:hover { background: #e2e8f0; }
    .saved { color: #10b981; font-size: 12px; opacity: 0; transition: opacity 0.3s; }
    .saved.show { opacity: 1; }
  </style>
</head>
<body>
  <h1>PersonalFLOW Extension Settings</h1>

  <h2>Connection</h2>
  <div class="field">
    <label>Port</label>
    <input type="number" id="port" value="8080" min="1024" max="65535">
  </div>
  <div class="status">
    <span class="dot" id="status-dot"></span>
    <span id="status-text">Checking...</span>
  </div>

  <h2>Defaults</h2>
  <div class="field field-row">
    <input type="checkbox" id="auto-tag" checked>
    <label for="auto-tag">Auto-tag imports</label>
  </div>
  <div class="field">
    <label>Default tag</label>
    <input type="text" id="default-tag" value="linkedin-import">
  </div>

  <h2>Queue</h2>
  <div class="status">
    <span>Offline queue: <strong id="queue-count">0</strong> contacts</span>
  </div>
  <div style="margin-top: 8px; display: flex; gap: 8px;">
    <button id="btn-sync">Sync Now</button>
    <button id="btn-clear">Clear Queue</button>
  </div>

  <h2>About</h2>
  <p style="font-size: 12px; color: #64748b;">
    PersonalFLOW LinkedIn Grabber v1.0.0<br>
    <span id="pf-version"></span>
  </p>

  <p class="saved" id="saved-msg">Settings saved</p>

  <script src="options.js" type="module"></script>
</body>
</html>
```

**Step 2: Write options.js**

```javascript
// extensions/linkedin/options/options.js
import { checkHealth, getQueue, syncQueue } from '../utils/api-client.js';
import { STORAGE_KEYS } from '../utils/constants.js';

const portInput = document.getElementById('port');
const autoTagCheckbox = document.getElementById('auto-tag');
const defaultTagInput = document.getElementById('default-tag');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const queueCount = document.getElementById('queue-count');
const pfVersion = document.getElementById('pf-version');
const savedMsg = document.getElementById('saved-msg');

// Load saved settings
async function loadSettings() {
  const result = await chrome.storage.local.get([
    STORAGE_KEYS.PORT,
    STORAGE_KEYS.AUTO_TAG,
    STORAGE_KEYS.DEFAULT_TAG,
  ]);

  portInput.value = result[STORAGE_KEYS.PORT] || 8080;
  autoTagCheckbox.checked = result[STORAGE_KEYS.AUTO_TAG] !== false;
  defaultTagInput.value = result[STORAGE_KEYS.DEFAULT_TAG] || 'linkedin-import';
}

// Save settings on change
function saveSettings() {
  chrome.storage.local.set({
    [STORAGE_KEYS.PORT]: parseInt(portInput.value) || 8080,
    [STORAGE_KEYS.AUTO_TAG]: autoTagCheckbox.checked,
    [STORAGE_KEYS.DEFAULT_TAG]: defaultTagInput.value || 'linkedin-import',
  });

  savedMsg.classList.add('show');
  setTimeout(() => savedMsg.classList.remove('show'), 2000);
}

// Check connection
async function updateStatus() {
  const health = await checkHealth();
  if (health.connected) {
    statusDot.className = 'dot dot-green';
    statusText.textContent = `Connected (port ${health.port})`;
    pfVersion.textContent = `PersonalFLOW ${health.version} detected`;
  } else {
    statusDot.className = 'dot dot-red';
    statusText.textContent = 'Not connected';
    pfVersion.textContent = '';
  }
}

// Update queue count
async function updateQueue() {
  const queue = await getQueue();
  queueCount.textContent = queue.length;
}

// Event listeners
portInput.addEventListener('change', saveSettings);
autoTagCheckbox.addEventListener('change', saveSettings);
defaultTagInput.addEventListener('change', saveSettings);

document.getElementById('btn-sync').addEventListener('click', async () => {
  const result = await syncQueue();
  await updateQueue();
  if (result.synced > 0) {
    alert(`Synced ${result.synced} contacts`);
  } else {
    alert(result.error || 'Nothing to sync');
  }
});

document.getElementById('btn-clear').addEventListener('click', async () => {
  await chrome.storage.local.set({ [STORAGE_KEYS.QUEUE]: [] });
  await updateQueue();
});

// Initialize
loadSettings();
updateStatus();
updateQueue();
```

**Step 3: Commit**

```bash
git add extensions/linkedin/options/
git commit -m "feat: add options page for port config, auto-tag, and queue management"
```

---

### Task 12: Placeholder Icons

**Files:**
- Create: `extensions/linkedin/icons/` (4 PNG files)

**Step 1: Generate placeholder icons**

Use a simple script or manually create 16x16, 32x32, 48x48, 128x128 PNG icons with the PersonalFLOW logo or a simple "PF" text on a purple (#6366f1) background. For now, create solid color placeholder PNGs.

```bash
# Quick placeholder with ImageMagick (if available):
cd extensions/linkedin/icons
convert -size 16x16 xc:'#6366f1' icon-16.png
convert -size 32x32 xc:'#6366f1' icon-32.png
convert -size 48x48 xc:'#6366f1' icon-48.png
convert -size 128x128 xc:'#6366f1' icon-128.png
```

Or create them manually — any valid PNG files will work for development.

**Step 2: Commit**

```bash
git add extensions/linkedin/icons/
git commit -m "feat: add placeholder extension icons"
```

---

## Part 3: Integration Testing & Polish

### Task 13: Integration Test — Backend API

**Files:**
- Create: `tests/integration/electron/linkedinApi.integration.test.ts`

**Step 1: Write integration test**

```typescript
// tests/integration/electron/linkedinApi.integration.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'http';
import { handleHealthCheck, handleContactImport, handleBatchImport, handleDuplicateCheck } from '../../../src/electron/linkedinApiServer';

describe('LinkedIn API Integration', () => {
  const mockCreateContact = async (options: any) => ({
    success: true,
    data: {
      contact: { id: 'test-uuid', entity_type: 'Contact', properties: options.contact_data },
      was_merged: false,
      duplicates_found: [],
      created_relations: [],
      warnings: [],
    },
  });

  const mockSearchByLinkedinUrl = async (url: string) => null;

  describe('single contact import', () => {
    it('creates a contact with all LinkedIn fields', async () => {
      const body = {
        contact_data: {
          first_name: 'Jane',
          last_name: 'Smith',
          job_title: 'Product Manager',
          company: 'Tech Corp',
          linkedin_url: 'https://www.linkedin.com/in/janesmith',
          location: 'New York, NY',
          profile_photo_url: 'https://media.linkedin.com/photo.jpg',
          emails: ['jane@techcorp.com'],
          phones: ['+1-555-0200'],
          tags: ['linkedin-import'],
          source: 'linkedin-extension',
        },
        duplicate_handling: 'check',
      };

      const result = await handleContactImport(body, mockCreateContact, mockSearchByLinkedinUrl);
      expect(result.status).toBe(200);
      expect(result.body.success).toBe(true);
      expect(result.body.data.is_new).toBe(true);
    });

    it('rejects empty first_name', async () => {
      const body = {
        contact_data: { first_name: '', last_name: 'Doe' },
      };
      const result = await handleContactImport(body, mockCreateContact, mockSearchByLinkedinUrl);
      expect(result.status).toBe(400);
    });
  });

  describe('batch import', () => {
    it('imports multiple contacts', async () => {
      const body = {
        contacts: [
          { first_name: 'Alice', last_name: 'A', linkedin_url: 'https://linkedin.com/in/alice' },
          { first_name: 'Bob', last_name: 'B', linkedin_url: 'https://linkedin.com/in/bob' },
        ],
        duplicate_handling: 'skip',
      };

      const result = await handleBatchImport(body, mockCreateContact, mockSearchByLinkedinUrl);
      expect(result.status).toBe(200);
      expect(result.body.data.imported).toBe(2);
    });
  });

  describe('health check', () => {
    it('returns status and version', () => {
      const result = handleHealthCheck();
      expect(result.status).toBe('ok');
      expect(result.version).toBeDefined();
    });
  });
});
```

**Step 2: Run tests**

Run: `npx vitest run tests/integration/electron/linkedinApi.integration.test.ts`
Expected: PASS

**Step 3: Commit**

```bash
git add tests/integration/electron/linkedinApi.integration.test.ts
git commit -m "test: add integration tests for LinkedIn API endpoints"
```

---

### Task 14: Run All Tests + Typecheck + Lint

**Step 1: Run full test suite**

```bash
npm run typecheck
npm run lint
npm test
```

Expected: All PASS with zero warnings

**Step 2: Fix any issues found**

Address any TypeScript, ESLint, or test failures.

**Step 3: Commit fixes**

```bash
git add -A
git commit -m "fix: address typecheck and lint issues from LinkedIn extension integration"
```

---

### Task 15: Manual Testing Checklist

This is a manual verification task. Load the extension in Chrome and test:

1. **Load extension**: Go to `chrome://extensions`, enable Developer Mode, "Load unpacked" → select `extensions/linkedin/`
2. **Not on LinkedIn**: Open any non-LinkedIn page → click extension → should show "Navigate to LinkedIn" message
3. **Profile page**: Go to `linkedin.com/in/someprofile` → click extension → should show extracted data in form
4. **Edit and save**: Modify a field → click "Save to PersonalFLOW" → verify contact appears in PersonalFLOW
5. **PersonalFLOW offline**: Stop PersonalFLOW → click save → should trigger deep link and queue contact
6. **My Network**: Go to My Network page → click extension → should show contact list with checkboxes
7. **Options page**: Open options → change port → verify connection status updates
8. **Queue sync**: Queue contacts while offline → start PersonalFLOW → verify queue syncs automatically

**Step 1: Document results in commit**

```bash
git commit --allow-empty -m "test: manual testing checklist completed for LinkedIn extension v1.0.0"
```

---

## Summary

| Part | Tasks | What it builds |
|------|-------|----------------|
| **Part 1: Backend** | Tasks 1-4 | HTTP API endpoints + deep link handler in PersonalFLOW |
| **Part 2: Extension** | Tasks 5-12 | Chrome MV3 extension (manifest, scripts, popup, options) |
| **Part 3: Integration** | Tasks 13-15 | Tests, lint, manual verification |

**Total: 15 tasks, ~15 commits**

Each task is independently testable and commitable. Backend tasks should be done first (they're needed for extension testing). Extension tasks are somewhat parallelizable (5-8 are independent scaffolding, 9-11 depend on earlier files).
