// tests/unit/electron/linkedinApiServer.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockCreateContact = vi.fn();
const mockSearchByLinkedinUrl = vi.fn();
const mockSearchByName = vi.fn();
const mockUpdateContact = vi.fn();

import {
  handleHealthCheck,
  handleContactImport,
  handleBatchImport,
  handleDuplicateCheck,
  handleNameLookup,
  handleContactUpdate,
  handleDiagnosticsReport,
  parseJsonBody,
  routeLinkedinApi,
  getLinkedinApiToken,
  resetLinkedinApiToken,
  recordExtensionContact,
  getLastExtensionContactAt,
  isExtensionConnected,
  EXTENSION_CONTACT_WINDOW_MS,
} from '../../../src/plugins/linkedin/server/linkedinApiServer';

describe('linkedinApiServer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('handleHealthCheck', () => {
    it('returns status ok', () => {
      const result = handleHealthCheck();
      expect(result).toEqual({ status: 'ok' });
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
      await expect(parseJsonBody(createMockReq([bigChunk]))).rejects.toThrow(
        'too large'
      );
    });
  });

  describe('handleContactImport', () => {
    it('validates required fields', async () => {
      const result = await handleContactImport(
        {},
        mockCreateContact,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );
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

      const result = await handleContactImport(
        body,
        mockCreateContact,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );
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

    it('returns 500 when createContact fails', async () => {
      mockCreateContact.mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const body = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
        },
        duplicate_handling: 'check',
      };

      const result = await handleContactImport(
        body,
        mockCreateContact,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );
      expect(result.status).toBe(500);
      expect(result.body.success).toBe(false);
    });

    it('normalizes email strings to objects', async () => {
      mockCreateContact.mockResolvedValue({
        success: true,
        data: {
          contact: { id: 'uuid-2', entity_type: 'Contact' },
          was_merged: false,
          duplicates_found: [],
          created_relations: [],
          warnings: [],
        },
      });

      const body = {
        contact_data: {
          first_name: 'Jane',
          last_name: 'Doe',
          emails: ['jane@example.com'],
        },
        duplicate_handling: 'check',
      };

      const result = await handleContactImport(
        body,
        mockCreateContact,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );
      expect(result.status).toBe(200);
      expect(mockCreateContact).toHaveBeenCalledWith(
        expect.objectContaining({
          contact_data: expect.objectContaining({
            emails: [{ address: 'jane@example.com', is_primary: false }],
          }),
        })
      );
    });

    // Story 57.1 — optional extraction_source provenance tag
    it('accepts a valid extraction_source and the value survives parsing', async () => {
      mockCreateContact.mockResolvedValue({
        success: true,
        data: {
          contact: { id: 'uuid-3', entity_type: 'Contact' },
          was_merged: false,
          duplicates_found: [],
          created_relations: [],
          warnings: [],
        },
      });

      const body = {
        contact_data: {
          first_name: 'Ada',
          last_name: 'Lovelace',
          extraction_source: 'voyager',
        },
        duplicate_handling: 'check',
      };

      const result = await handleContactImport(
        body,
        mockCreateContact,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );
      expect(result.status).toBe(200);
      expect(result.body.success).toBe(true);
      expect(mockCreateContact).toHaveBeenCalledWith(
        expect.objectContaining({
          contact_data: expect.objectContaining({
            extraction_source: 'voyager',
          }),
        })
      );
    });

    it('accepts a payload without extraction_source (older extension builds)', async () => {
      mockCreateContact.mockResolvedValue({
        success: true,
        data: {
          contact: { id: 'uuid-4', entity_type: 'Contact' },
          was_merged: false,
          duplicates_found: [],
          created_relations: [],
          warnings: [],
        },
      });

      const body = {
        contact_data: { first_name: 'Ada', last_name: 'Lovelace' },
        duplicate_handling: 'check',
      };

      const result = await handleContactImport(
        body,
        mockCreateContact,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );
      expect(result.status).toBe(200);
      expect(result.body.success).toBe(true);
    });

    it('rejects an invalid extraction_source value', async () => {
      const body = {
        contact_data: {
          first_name: 'Ada',
          last_name: 'Lovelace',
          extraction_source: 'telepathy',
        },
        duplicate_handling: 'check',
      };

      const result = await handleContactImport(
        body,
        mockCreateContact,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );
      expect(result.status).toBe(400);
      expect(result.body.success).toBe(false);
      expect(mockCreateContact).not.toHaveBeenCalled();
    });
  });

  describe('handleBatchImport', () => {
    it('validates required fields', async () => {
      const result = await handleBatchImport(
        {},
        mockCreateContact,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );
      expect(result.status).toBe(400);
    });

    it('imports multiple contacts', async () => {
      mockCreateContact.mockResolvedValue({
        success: true,
        data: {
          contact: { id: 'uuid-batch', entity_type: 'Contact' },
          was_merged: false,
          duplicates_found: [],
          created_relations: [],
          warnings: [],
        },
      });

      const body = {
        contacts: [
          { first_name: 'Alice', last_name: 'A' },
          { first_name: 'Bob', last_name: 'B' },
        ],
        duplicate_handling: 'skip',
      };

      const result = await handleBatchImport(
        body,
        mockCreateContact,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );
      expect(result.status).toBe(200);
      expect(result.body.data.imported).toBe(2);
      expect(result.body.data.results).toHaveLength(2);
    });

    it('handles individual contact failures gracefully', async () => {
      mockCreateContact
        .mockResolvedValueOnce({
          success: true,
          data: {
            contact: { id: 'uuid-ok', entity_type: 'Contact' },
            was_merged: false,
            duplicates_found: [],
          },
        })
        .mockRejectedValueOnce(new Error('DB error'));

      const body = {
        contacts: [
          { first_name: 'Alice', last_name: 'A' },
          { first_name: 'Bob', last_name: 'B' },
        ],
        duplicate_handling: 'skip',
      };

      const result = await handleBatchImport(
        body,
        mockCreateContact,
        mockSearchByLinkedinUrl,
        mockUpdateContact
      );
      expect(result.status).toBe(200);
      expect(result.body.data.imported).toBe(1);
      expect(result.body.data.skipped).toBe(1);
    });
  });

  describe('handleDuplicateCheck', () => {
    it('returns error for empty linkedin_url', async () => {
      const result = await handleDuplicateCheck('', mockSearchByLinkedinUrl);
      expect(result.status).toBe(400);
    });

    it('returns exists:true when contact found', async () => {
      mockSearchByLinkedinUrl.mockResolvedValue({
        id: 'uuid-existing',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          job_title: 'Engineer',
          company: 'Acme',
          location: 'Zurich',
          headline: 'Engineer at Acme',
          linkedin_url: 'https://www.linkedin.com/in/johndoe',
        },
      });

      const result = await handleDuplicateCheck(
        'https://www.linkedin.com/in/johndoe',
        mockSearchByLinkedinUrl
      );
      expect(result.status).toBe(200);
      expect(result.body.exists).toBe(true);
      expect(result.body.contact.id).toBe('uuid-existing');
      expect(result.body.contact.job_title).toBe('Engineer');
      expect(result.body.contact.company).toBe('Acme');
      expect(result.body.contact.location).toBe('Zurich');
      expect(result.body.contact.headline).toBe('Engineer at Acme');
      expect(result.body.contact.linkedin_url).toBe(
        'https://www.linkedin.com/in/johndoe'
      );
    });

    it('returns exists:true with undefined fields when properties are sparse', async () => {
      mockSearchByLinkedinUrl.mockResolvedValue({
        id: 'uuid-sparse',
        properties: {
          first_name: 'Jane',
          last_name: 'Roe',
          // job_title, company, location, headline, linkedin_url omitted
        },
      });

      const result = await handleDuplicateCheck(
        'https://www.linkedin.com/in/janeroe',
        mockSearchByLinkedinUrl
      );
      expect(result.status).toBe(200);
      expect(result.body.exists).toBe(true);
      expect(result.body.contact.id).toBe('uuid-sparse');
      expect(result.body.contact.job_title).toBeUndefined();
      expect(result.body.contact.company).toBeUndefined();
      expect(result.body.contact.location).toBeUndefined();
      expect(result.body.contact.headline).toBeUndefined();
      expect(result.body.contact.linkedin_url).toBeUndefined();
    });

    it('returns exists:false when no contact found', async () => {
      mockSearchByLinkedinUrl.mockResolvedValue(null);

      const result = await handleDuplicateCheck(
        'https://www.linkedin.com/in/nobody',
        mockSearchByLinkedinUrl
      );
      expect(result.status).toBe(200);
      expect(result.body.exists).toBe(false);
    });

    it('returns 500 when search throws an error', async () => {
      mockSearchByLinkedinUrl.mockRejectedValue(new Error('DB down'));

      const result = await handleDuplicateCheck(
        'https://www.linkedin.com/in/someone',
        mockSearchByLinkedinUrl
      );
      expect(result.status).toBe(500);
      expect(result.body.success).toBe(false);
      expect(result.body.error).toBe('Duplicate check failed');
    });
  });

  describe('routeLinkedinApi', () => {
    function createMockRes() {
      const headers: Record<string, string> = {};
      let statusCode = 0;
      let body = '';
      return {
        setHeader(key: string, value: string) {
          headers[key] = value;
        },
        writeHead(code: number, hdrs?: Record<string, string>) {
          statusCode = code;
          if (hdrs) Object.assign(headers, hdrs);
        },
        end(data?: string) {
          body = data || '';
        },
        getStatusCode: () => statusCode,
        getBody: () => body,
        getHeaders: () => headers,
      };
    }

    function createMockIncoming(
      method: string,
      urlStr: string,
      origin?: string,
      extraHeaders?: Record<string, string>
    ) {
      return {
        method,
        url: urlStr,
        headers: { origin: origin || '', ...extraHeaders },
        on: vi.fn(),
        socket: { remoteAddress: '127.0.0.1' },
      };
    }

    it('returns false for non-linkedin routes', () => {
      const req = createMockIncoming('GET', '/oauth/callback');
      const res = createMockRes();
      const url = new URL('http://localhost:8080/oauth/callback');

      const handled = routeLinkedinApi(req as any, res as any, url, {
        createContact: mockCreateContact,
        searchByLinkedinUrl: mockSearchByLinkedinUrl,
        searchByName: mockSearchByName,
        updateContact: mockUpdateContact,
      });
      expect(handled).toBe(false);
    });

    it('handles CORS preflight for linkedin routes', () => {
      const req = createMockIncoming(
        'OPTIONS',
        '/api/linkedin/health',
        'chrome-extension://abc123'
      );
      const res = createMockRes();
      const url = new URL('http://localhost:8080/api/linkedin/health');

      const handled = routeLinkedinApi(req as any, res as any, url, {
        createContact: mockCreateContact,
        searchByLinkedinUrl: mockSearchByLinkedinUrl,
        searchByName: mockSearchByName,
        updateContact: mockUpdateContact,
      });
      expect(handled).toBe(true);
      expect(res.getStatusCode()).toBe(204);
      expect(res.getHeaders()['Access-Control-Allow-Origin']).toBe(
        'chrome-extension://abc123'
      );
    });

    it('routes GET /api/linkedin/health correctly', () => {
      const req = createMockIncoming('GET', '/api/linkedin/health');
      const res = createMockRes();
      const url = new URL('http://localhost:8080/api/linkedin/health');

      const handled = routeLinkedinApi(req as any, res as any, url, {
        createContact: mockCreateContact,
        searchByLinkedinUrl: mockSearchByLinkedinUrl,
        searchByName: mockSearchByName,
        updateContact: mockUpdateContact,
      });
      expect(handled).toBe(true);
      const body = JSON.parse(res.getBody());
      expect(body).toEqual({ status: 'ok' });
    });

    it('returns 404 for unknown linkedin routes (with valid token)', () => {
      const token = getLinkedinApiToken();
      const req = createMockIncoming(
        'GET',
        '/api/linkedin/unknown',
        'chrome-extension://abc',
        { 'x-pf-token': token }
      );
      const res = createMockRes();
      const url = new URL('http://localhost:8080/api/linkedin/unknown');

      const handled = routeLinkedinApi(req as any, res as any, url, {
        createContact: mockCreateContact,
        searchByLinkedinUrl: mockSearchByLinkedinUrl,
        searchByName: mockSearchByName,
        updateContact: mockUpdateContact,
      });
      expect(handled).toBe(true);
      expect(res.getStatusCode()).toBe(404);
    });

    it('returns 401 for unknown linkedin routes without token', () => {
      const req = createMockIncoming('GET', '/api/linkedin/unknown');
      const res = createMockRes();
      const url = new URL('http://localhost:8080/api/linkedin/unknown');

      const handled = routeLinkedinApi(req as any, res as any, url, {
        createContact: mockCreateContact,
        searchByLinkedinUrl: mockSearchByLinkedinUrl,
        searchByName: mockSearchByName,
        updateContact: mockUpdateContact,
      });
      expect(handled).toBe(true);
      expect(res.getStatusCode()).toBe(401);
    });

    it('does not set CORS origin for disallowed origins', () => {
      const req = createMockIncoming(
        'GET',
        '/api/linkedin/health',
        'https://evil.com'
      );
      const res = createMockRes();
      const url = new URL('http://localhost:8080/api/linkedin/health');

      routeLinkedinApi(req as any, res as any, url, {
        createContact: mockCreateContact,
        searchByLinkedinUrl: mockSearchByLinkedinUrl,
        searchByName: mockSearchByName,
        updateContact: mockUpdateContact,
      });
      expect(res.getHeaders()['Access-Control-Allow-Origin']).toBeUndefined();
    });

    it('does not set CORS origin for http://localhost origins', () => {
      const req = createMockIncoming(
        'GET',
        '/api/linkedin/health',
        'http://localhost:3000'
      );
      const res = createMockRes();
      const url = new URL('http://localhost:8080/api/linkedin/health');

      routeLinkedinApi(req as any, res as any, url, {
        createContact: mockCreateContact,
        searchByLinkedinUrl: mockSearchByLinkedinUrl,
        searchByName: mockSearchByName,
        updateContact: mockUpdateContact,
      });
      expect(res.getHeaders()['Access-Control-Allow-Origin']).toBeUndefined();
    });

    it('returns 401 for authenticated routes without X-PF-Token', () => {
      const req = createMockIncoming(
        'GET',
        '/api/linkedin/check?linkedin_url=https://linkedin.com/in/test'
      );
      const res = createMockRes();
      const url = new URL(
        'http://localhost:8080/api/linkedin/check?linkedin_url=https://linkedin.com/in/test'
      );

      routeLinkedinApi(req as any, res as any, url, {
        createContact: mockCreateContact,
        searchByLinkedinUrl: mockSearchByLinkedinUrl,
        searchByName: mockSearchByName,
        updateContact: mockUpdateContact,
      });
      expect(res.getStatusCode()).toBe(401);
      const body = JSON.parse(res.getBody());
      expect(body.success).toBe(false);
      expect(body.error).toContain('Unauthorized');
    });

    it('returns 401 for authenticated routes with wrong X-PF-Token', () => {
      const req = createMockIncoming(
        'GET',
        '/api/linkedin/check?linkedin_url=https://linkedin.com/in/test',
        'chrome-extension://abc',
        { 'x-pf-token': 'wrong-token' }
      );
      const res = createMockRes();
      const url = new URL(
        'http://localhost:8080/api/linkedin/check?linkedin_url=https://linkedin.com/in/test'
      );

      routeLinkedinApi(req as any, res as any, url, {
        createContact: mockCreateContact,
        searchByLinkedinUrl: mockSearchByLinkedinUrl,
        searchByName: mockSearchByName,
        updateContact: mockUpdateContact,
      });
      expect(res.getStatusCode()).toBe(401);
    });

    it('allows health check without auth token', () => {
      const req = createMockIncoming('GET', '/api/linkedin/health');
      const res = createMockRes();
      const url = new URL('http://localhost:8080/api/linkedin/health');

      routeLinkedinApi(req as any, res as any, url, {
        createContact: mockCreateContact,
        searchByLinkedinUrl: mockSearchByLinkedinUrl,
        searchByName: mockSearchByName,
        updateContact: mockUpdateContact,
      });
      expect(res.getStatusCode()).toBe(200);
    });

    it('returns auth token from /api/linkedin/auth for chrome-extension origin', () => {
      const req = createMockIncoming(
        'GET',
        '/api/linkedin/auth',
        'chrome-extension://abc123'
      );
      const res = createMockRes();
      const url = new URL('http://localhost:8080/api/linkedin/auth');

      routeLinkedinApi(req as any, res as any, url, {
        createContact: mockCreateContact,
        searchByLinkedinUrl: mockSearchByLinkedinUrl,
        searchByName: mockSearchByName,
        updateContact: mockUpdateContact,
      });
      expect(res.getStatusCode()).toBe(200);
      const body = JSON.parse(res.getBody());
      expect(body.token).toBe(getLinkedinApiToken());
    });

    it('rejects /api/linkedin/auth for non-extension origins', () => {
      const req = createMockIncoming(
        'GET',
        '/api/linkedin/auth',
        'https://evil.com'
      );
      const res = createMockRes();
      const url = new URL('http://localhost:8080/api/linkedin/auth');

      routeLinkedinApi(req as any, res as any, url, {
        createContact: mockCreateContact,
        searchByLinkedinUrl: mockSearchByLinkedinUrl,
        searchByName: mockSearchByName,
        updateContact: mockUpdateContact,
      });
      expect(res.getStatusCode()).toBe(403);
    });

    it('rejects /api/linkedin/auth with no origin', () => {
      const req = createMockIncoming('GET', '/api/linkedin/auth');
      const res = createMockRes();
      const url = new URL('http://localhost:8080/api/linkedin/auth');

      routeLinkedinApi(req as any, res as any, url, {
        createContact: mockCreateContact,
        searchByLinkedinUrl: mockSearchByLinkedinUrl,
        searchByName: mockSearchByName,
        updateContact: mockUpdateContact,
      });
      expect(res.getStatusCode()).toBe(403);
    });

    describe('extension origin pinning (PF_LINKEDIN_EXTENSION_IDS)', () => {
      const ORIGINAL_ENV = process.env.PF_LINKEDIN_EXTENSION_IDS;

      afterEach(() => {
        if (ORIGINAL_ENV === undefined) {
          delete process.env.PF_LINKEDIN_EXTENSION_IDS;
        } else {
          process.env.PF_LINKEDIN_EXTENSION_IDS = ORIGINAL_ENV;
        }
      });

      it('accepts any chrome-extension:// origin when unset (default behavior)', () => {
        delete process.env.PF_LINKEDIN_EXTENSION_IDS;
        const req = createMockIncoming(
          'GET',
          '/api/linkedin/auth',
          'chrome-extension://someRandomUnpackedId'
        );
        const res = createMockRes();
        const url = new URL('http://localhost:8080/api/linkedin/auth');

        routeLinkedinApi(req as any, res as any, url, {
          createContact: mockCreateContact,
          searchByLinkedinUrl: mockSearchByLinkedinUrl,
          searchByName: mockSearchByName,
          updateContact: mockUpdateContact,
        });
        expect(res.getStatusCode()).toBe(200);
      });

      it('accepts /api/linkedin/auth from an allowlisted extension id', () => {
        process.env.PF_LINKEDIN_EXTENSION_IDS = 'abc123,def456';
        const req = createMockIncoming(
          'GET',
          '/api/linkedin/auth',
          'chrome-extension://abc123'
        );
        const res = createMockRes();
        const url = new URL('http://localhost:8080/api/linkedin/auth');

        routeLinkedinApi(req as any, res as any, url, {
          createContact: mockCreateContact,
          searchByLinkedinUrl: mockSearchByLinkedinUrl,
          searchByName: mockSearchByName,
          updateContact: mockUpdateContact,
        });
        expect(res.getStatusCode()).toBe(200);
      });

      it('rejects /api/linkedin/auth from a non-allowlisted extension id', () => {
        process.env.PF_LINKEDIN_EXTENSION_IDS = 'abc123,def456';
        const req = createMockIncoming(
          'GET',
          '/api/linkedin/auth',
          'chrome-extension://someOtherId'
        );
        const res = createMockRes();
        const url = new URL('http://localhost:8080/api/linkedin/auth');

        routeLinkedinApi(req as any, res as any, url, {
          createContact: mockCreateContact,
          searchByLinkedinUrl: mockSearchByLinkedinUrl,
          searchByName: mockSearchByName,
          updateContact: mockUpdateContact,
        });
        expect(res.getStatusCode()).toBe(403);
      });

      it('does not echo CORS origin for a non-allowlisted extension id', () => {
        process.env.PF_LINKEDIN_EXTENSION_IDS = 'abc123';
        const req = createMockIncoming(
          'GET',
          '/api/linkedin/health',
          'chrome-extension://someOtherId'
        );
        const res = createMockRes();
        const url = new URL('http://localhost:8080/api/linkedin/health');

        routeLinkedinApi(req as any, res as any, url, {
          createContact: mockCreateContact,
          searchByLinkedinUrl: mockSearchByLinkedinUrl,
          searchByName: mockSearchByName,
          updateContact: mockUpdateContact,
        });
        expect(res.getHeaders()['Access-Control-Allow-Origin']).toBeUndefined();
      });

      it('echoes CORS origin for an allowlisted extension id', () => {
        process.env.PF_LINKEDIN_EXTENSION_IDS = 'abc123';
        const req = createMockIncoming(
          'GET',
          '/api/linkedin/health',
          'chrome-extension://abc123'
        );
        const res = createMockRes();
        const url = new URL('http://localhost:8080/api/linkedin/health');

        routeLinkedinApi(req as any, res as any, url, {
          createContact: mockCreateContact,
          searchByLinkedinUrl: mockSearchByLinkedinUrl,
          searchByName: mockSearchByName,
          updateContact: mockUpdateContact,
        });
        expect(res.getHeaders()['Access-Control-Allow-Origin']).toBe(
          'chrome-extension://abc123'
        );
      });
    });

    describe('trust-on-first-use extension pinning', () => {
      const ORIGINAL_ENV = process.env.PF_LINKEDIN_EXTENSION_IDS;

      /**
       * Handlers wired the way src/plugins/linkedin/index.ts wires them: a
       * warm in-memory pin list read synchronously, a recorder that appends
       * to it, and an approval-required notifier.
       */
      function createPinningHandlers(initialPinned: string[] = []) {
        const pinned = [...initialPinned];
        const recordApprovedExtensionId = vi.fn((id: string) => {
          if (!pinned.includes(id)) pinned.push(id);
        });
        const onExtensionApprovalRequired = vi.fn();
        return {
          pinned,
          recordApprovedExtensionId,
          onExtensionApprovalRequired,
          handlers: {
            createContact: mockCreateContact,
            searchByLinkedinUrl: mockSearchByLinkedinUrl,
            searchByName: mockSearchByName,
            updateContact: mockUpdateContact,
            getApprovedExtensionIds: () => pinned,
            recordApprovedExtensionId,
            onExtensionApprovalRequired,
          },
        };
      }

      function requestAuth(origin: string | undefined, handlers: any) {
        const req = createMockIncoming('GET', '/api/linkedin/auth', origin);
        const res = createMockRes();
        const url = new URL('http://localhost:8080/api/linkedin/auth');
        routeLinkedinApi(req as any, res as any, url, handlers);
        return res;
      }

      beforeEach(() => {
        delete process.env.PF_LINKEDIN_EXTENSION_IDS;
      });

      afterEach(() => {
        if (ORIGINAL_ENV === undefined) {
          delete process.env.PF_LINKEDIN_EXTENSION_IDS;
        } else {
          process.env.PF_LINKEDIN_EXTENSION_IDS = ORIGINAL_ENV;
        }
      });

      it('pins the first extension to ask and hands it the token', () => {
        const ctx = createPinningHandlers();

        const res = requestAuth('chrome-extension://firstExt', ctx.handlers);

        expect(res.getStatusCode()).toBe(200);
        expect(JSON.parse(res.getBody()).token).toBe(getLinkedinApiToken());
        expect(ctx.recordApprovedExtensionId).toHaveBeenCalledWith('firstExt');
        expect(ctx.pinned).toEqual(['firstExt']);
        expect(ctx.onExtensionApprovalRequired).not.toHaveBeenCalled();
      });

      it('refuses a DIFFERENT extension with 403, no token, and an approval event', () => {
        const ctx = createPinningHandlers();
        requestAuth('chrome-extension://firstExt', ctx.handlers);
        ctx.recordApprovedExtensionId.mockClear();

        const res = requestAuth('chrome-extension://rogueExt', ctx.handlers);

        expect(res.getStatusCode()).toBe(403);
        const body = JSON.parse(res.getBody());
        expect(body.success).toBe(false);
        expect(body.token).toBeUndefined();
        expect(body.error).toBe(
          'Forbidden: this Chrome extension is not approved for this PersonalFLOW install'
        );
        expect(ctx.onExtensionApprovalRequired).toHaveBeenCalledWith(
          'rogueExt'
        );
        // The rogue extension must not steal or share the pin.
        expect(ctx.recordApprovedExtensionId).not.toHaveBeenCalled();
        expect(ctx.pinned).toEqual(['firstExt']);
      });

      it('keeps serving the already-pinned extension on later requests', () => {
        const ctx = createPinningHandlers(['firstExt']);

        const res = requestAuth('chrome-extension://firstExt', ctx.handlers);

        expect(res.getStatusCode()).toBe(200);
        expect(JSON.parse(res.getBody()).token).toBe(getLinkedinApiToken());
        // Already pinned — no duplicate write, no approval prompt.
        expect(ctx.recordApprovedExtensionId).not.toHaveBeenCalled();
        expect(ctx.onExtensionApprovalRequired).not.toHaveBeenCalled();
        expect(ctx.pinned).toEqual(['firstExt']);
      });

      it('lets PF_LINKEDIN_EXTENSION_IDS win: the env id is served and never pinned', () => {
        process.env.PF_LINKEDIN_EXTENSION_IDS = 'opsPinnedExt';
        const ctx = createPinningHandlers();

        const res = requestAuth(
          'chrome-extension://opsPinnedExt',
          ctx.handlers
        );

        expect(res.getStatusCode()).toBe(200);
        expect(JSON.parse(res.getBody()).token).toBe(getLinkedinApiToken());
        expect(ctx.recordApprovedExtensionId).not.toHaveBeenCalled();
        expect(ctx.pinned).toEqual([]);
      });

      it('lets PF_LINKEDIN_EXTENSION_IDS win: a TOFU-pinned id is refused when env excludes it', () => {
        process.env.PF_LINKEDIN_EXTENSION_IDS = 'opsPinnedExt';
        const ctx = createPinningHandlers(['firstExt']);

        const res = requestAuth('chrome-extension://firstExt', ctx.handlers);

        expect(res.getStatusCode()).toBe(403);
        expect(JSON.parse(res.getBody()).token).toBeUndefined();
        // Env refusals raise no approval prompt — approving in-app could not
        // change the outcome while the env var is authoritative.
        expect(ctx.onExtensionApprovalRequired).not.toHaveBeenCalled();
      });

      it('still refuses a web-page origin with 403 and raises no approval prompt', () => {
        const ctx = createPinningHandlers();

        const res = requestAuth('https://evil.com', ctx.handlers);

        expect(res.getStatusCode()).toBe(403);
        expect(JSON.parse(res.getBody()).error).toBe(
          'Forbidden: only Chrome extensions may request auth tokens'
        );
        expect(ctx.onExtensionApprovalRequired).not.toHaveBeenCalled();
        expect(ctx.recordApprovedExtensionId).not.toHaveBeenCalled();
      });

      it('still refuses a request with no Origin header with 403', () => {
        const ctx = createPinningHandlers();

        const res = requestAuth(undefined, ctx.handlers);

        expect(res.getStatusCode()).toBe(403);
        expect(JSON.parse(res.getBody()).token).toBeUndefined();
        expect(ctx.onExtensionApprovalRequired).not.toHaveBeenCalled();
      });

      it('behaves exactly as before when the pinning deps are absent', () => {
        const legacyHandlers = {
          createContact: mockCreateContact,
          searchByLinkedinUrl: mockSearchByLinkedinUrl,
          searchByName: mockSearchByName,
          updateContact: mockUpdateContact,
        };

        const first = requestAuth('chrome-extension://extA', legacyHandlers);
        const second = requestAuth('chrome-extension://extB', legacyHandlers);

        expect(first.getStatusCode()).toBe(200);
        expect(JSON.parse(first.getBody()).token).toBe(getLinkedinApiToken());
        expect(second.getStatusCode()).toBe(200);
        expect(JSON.parse(second.getBody()).token).toBe(getLinkedinApiToken());
      });

      it('falls into pinning (not allow-all) when the pin read throws', () => {
        const recordApprovedExtensionId = vi.fn();
        const handlers = {
          createContact: mockCreateContact,
          searchByLinkedinUrl: mockSearchByLinkedinUrl,
          searchByName: mockSearchByName,
          updateContact: mockUpdateContact,
          getApprovedExtensionIds: () => {
            throw new Error('settings unavailable');
          },
          recordApprovedExtensionId,
        };

        const res = requestAuth('chrome-extension://extA', handlers);

        expect(res.getStatusCode()).toBe(200);
        expect(recordApprovedExtensionId).toHaveBeenCalledWith('extA');
      });

      it('treats a non-array pin list as "nothing pinned yet"', () => {
        const recordApprovedExtensionId = vi.fn();
        const handlers = {
          createContact: mockCreateContact,
          searchByLinkedinUrl: mockSearchByLinkedinUrl,
          searchByName: mockSearchByName,
          updateContact: mockUpdateContact,
          getApprovedExtensionIds: () => 'corrupt' as unknown as string[],
          recordApprovedExtensionId,
        };

        const res = requestAuth('chrome-extension://extA', handlers);

        expect(res.getStatusCode()).toBe(200);
        expect(recordApprovedExtensionId).toHaveBeenCalledWith('extA');
      });

      it('refuses cleanly when no approval notifier is wired', () => {
        const handlers = {
          createContact: mockCreateContact,
          searchByLinkedinUrl: mockSearchByLinkedinUrl,
          searchByName: mockSearchByName,
          updateContact: mockUpdateContact,
          getApprovedExtensionIds: () => ['firstExt'],
        };

        const res = requestAuth('chrome-extension://rogueExt', handlers);

        expect(res.getStatusCode()).toBe(403);
        expect(JSON.parse(res.getBody()).token).toBeUndefined();
      });

      it('refuses an extension Origin with an empty id', () => {
        const ctx = createPinningHandlers();

        const res = requestAuth('chrome-extension://', ctx.handlers);

        expect(res.getStatusCode()).toBe(403);
        expect(JSON.parse(res.getBody()).error).toBe(
          'Forbidden: only Chrome extensions may request auth tokens'
        );
        expect(ctx.recordApprovedExtensionId).not.toHaveBeenCalled();
      });

      it('does not let a throwing host hook break the auth route', () => {
        const handlers = {
          createContact: mockCreateContact,
          searchByLinkedinUrl: mockSearchByLinkedinUrl,
          searchByName: mockSearchByName,
          updateContact: mockUpdateContact,
          getApprovedExtensionIds: () => [],
          recordApprovedExtensionId: () => {
            throw new Error('settings write blew up');
          },
        };

        const res = requestAuth('chrome-extension://extA', handlers);

        expect(res.getStatusCode()).toBe(200);
        expect(JSON.parse(res.getBody()).token).toBe(getLinkedinApiToken());
      });

      it('strips a path segment from a crafted extension Origin before comparing', () => {
        const ctx = createPinningHandlers(['firstExt']);

        const res = requestAuth(
          'chrome-extension://rogueExt/../firstExt',
          ctx.handlers
        );

        expect(res.getStatusCode()).toBe(403);
        expect(ctx.onExtensionApprovalRequired).toHaveBeenCalledWith(
          'rogueExt'
        );
      });

      it('does not echo CORS origin to a non-pinned extension', () => {
        const ctx = createPinningHandlers(['firstExt']);
        const req = createMockIncoming(
          'GET',
          '/api/linkedin/health',
          'chrome-extension://rogueExt'
        );
        const res = createMockRes();
        const url = new URL('http://localhost:8080/api/linkedin/health');

        routeLinkedinApi(req as any, res as any, url, ctx.handlers);

        expect(res.getHeaders()['Access-Control-Allow-Origin']).toBeUndefined();
      });

      it('refuses an authenticated write route from a non-pinned extension holding a valid token', () => {
        const ctx = createPinningHandlers(['firstExt']);
        const req = createMockIncoming(
          'GET',
          '/api/linkedin/check?linkedin_url=https://linkedin.com/in/test',
          'chrome-extension://rogueExt',
          { 'x-pf-token': getLinkedinApiToken() }
        );
        const res = createMockRes();
        const url = new URL(
          'http://localhost:8080/api/linkedin/check?linkedin_url=https://linkedin.com/in/test'
        );

        routeLinkedinApi(req as any, res as any, url, ctx.handlers);

        expect(res.getStatusCode()).toBe(403);
        expect(JSON.parse(res.getBody()).error).toBe(
          'Forbidden: this Chrome extension is not approved for this PersonalFLOW install'
        );
        expect(mockSearchByLinkedinUrl).not.toHaveBeenCalled();
      });

      it('still serves authenticated routes to the pinned extension', async () => {
        mockSearchByLinkedinUrl.mockResolvedValue(null);
        const ctx = createPinningHandlers(['firstExt']);
        const req = createMockIncoming(
          'GET',
          '/api/linkedin/check?linkedin_url=https://linkedin.com/in/test',
          'chrome-extension://firstExt',
          { 'x-pf-token': getLinkedinApiToken() }
        );
        const res = createMockRes();
        const url = new URL(
          'http://localhost:8080/api/linkedin/check?linkedin_url=https://linkedin.com/in/test'
        );

        const handled = routeLinkedinApi(
          req as any,
          res as any,
          url,
          ctx.handlers
        );
        // The check route resolves asynchronously — let it settle.
        await new Promise((resolve) => setImmediate(resolve));

        expect(handled).toBe(true);
        expect(res.getStatusCode()).toBe(200);
        expect(JSON.parse(res.getBody())).toEqual({ exists: false });
        expect(mockSearchByLinkedinUrl).toHaveBeenCalledWith(
          'https://linkedin.com/in/test'
        );
      });
    });
  });

  describe('handleNameLookup', () => {
    it('returns 400 if firstName is empty', async () => {
      const result = await handleNameLookup('', 'Doe', mockSearchByName);
      expect(result.status).toBe(400);
      expect(result.body.success).toBe(false);
    });

    it('returns 400 if lastName is empty', async () => {
      const result = await handleNameLookup('John', '', mockSearchByName);
      expect(result.status).toBe(400);
      expect(result.body.success).toBe(false);
    });

    it('returns found:true with contact when match exists', async () => {
      mockSearchByName.mockResolvedValue([
        {
          id: 'uuid-found',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            job_title: 'Engineer',
            company: 'Acme',
            location: 'Zurich',
            linkedin_url: 'https://linkedin.com/in/johndoe',
          },
        },
      ]);

      const result = await handleNameLookup('John', 'Doe', mockSearchByName);
      expect(result.status).toBe(200);
      expect(result.body.found).toBe(true);
      expect(result.body.contact.id).toBe('uuid-found');
      expect(result.body.contact.first_name).toBe('John');
      expect(result.body.contact.job_title).toBe('Engineer');
      expect(result.body.contact.location).toBe('Zurich');
    });

    it('returns found:false when no match exists', async () => {
      mockSearchByName.mockResolvedValue([]);

      const result = await handleNameLookup('Nobody', 'Here', mockSearchByName);
      expect(result.status).toBe(200);
      expect(result.body.found).toBe(false);
    });

    it('returns 500 when searchByName throws', async () => {
      mockSearchByName.mockRejectedValue(new Error('DB down'));

      const result = await handleNameLookup('John', 'Doe', mockSearchByName);
      expect(result.status).toBe(500);
      expect(result.body.success).toBe(false);
    });
  });

  describe('handleContactUpdate', () => {
    it('returns 400 for invalid body (missing first_name)', async () => {
      const result = await handleContactUpdate(
        'uuid-1',
        { last_name: 'Doe' },
        mockUpdateContact
      );
      expect(result.status).toBe(400);
      expect(result.body.success).toBe(false);
    });

    it('returns 200 with updated:true for valid body', async () => {
      mockUpdateContact.mockResolvedValue({
        success: true,
        data: { contact: { id: 'uuid-1' } },
      });

      const result = await handleContactUpdate(
        'uuid-1',
        { first_name: 'John', last_name: 'Doe', job_title: 'CTO' },
        mockUpdateContact
      );
      expect(result.status).toBe(200);
      expect(result.body.success).toBe(true);
      expect(result.body.data.updated).toBe(true);
    });

    it('normalizes email strings to objects', async () => {
      mockUpdateContact.mockResolvedValue({
        success: true,
        data: { contact: { id: 'uuid-1' } },
      });

      await handleContactUpdate(
        'uuid-1',
        {
          first_name: 'Jane',
          last_name: 'Doe',
          emails: ['jane@example.com'],
        },
        mockUpdateContact
      );
      expect(mockUpdateContact).toHaveBeenCalledWith(
        'uuid-1',
        expect.objectContaining({
          add_emails: [{ address: 'jane@example.com', is_primary: false }],
        })
      );
    });

    // Story 57.1 — extraction_source is accepted by the schema but must
    // NEVER be persisted. The update route writes contact_data wholesale
    // into entity properties, so the handler must strip the tag.
    it('accepts extraction_source but does not pass it to the workflow', async () => {
      mockUpdateContact.mockResolvedValue({
        success: true,
        data: { contact: { id: 'uuid-1' } },
      });

      const result = await handleContactUpdate(
        'uuid-1',
        {
          first_name: 'Jane',
          last_name: 'Doe',
          job_title: 'CTO',
          extraction_source: 'manual-edit',
        },
        mockUpdateContact
      );

      expect(result.status).toBe(200);
      expect(result.body.success).toBe(true);

      expect(mockUpdateContact).toHaveBeenCalledTimes(1);
      const [, options] = mockUpdateContact.mock.calls[0];
      expect(options.contact_data).not.toHaveProperty('extraction_source');
      // The rest of the capture still flows through untouched.
      expect(options.contact_data).toEqual(
        expect.objectContaining({ first_name: 'Jane', job_title: 'CTO' })
      );
    });

    it('returns 500 when updateContact returns failure', async () => {
      mockUpdateContact.mockResolvedValue({
        success: false,
        error: 'Not found',
      });

      const result = await handleContactUpdate(
        'uuid-1',
        { first_name: 'John', last_name: 'Doe' },
        mockUpdateContact
      );
      expect(result.status).toBe(500);
      expect(result.body.success).toBe(false);
    });

    it('returns 500 when updateContact throws', async () => {
      mockUpdateContact.mockRejectedValue(new Error('DB error'));

      const result = await handleContactUpdate(
        'uuid-1',
        { first_name: 'John', last_name: 'Doe' },
        mockUpdateContact
      );
      expect(result.status).toBe(500);
      expect(result.body.success).toBe(false);
    });
  });

  describe('getLinkedinApiToken', () => {
    it('returns a non-empty string', () => {
      const token = getLinkedinApiToken();
      expect(typeof token).toBe('string');
      expect(token.length).toBeGreaterThan(0);
    });

    it('returns a new token after reset', () => {
      const oldToken = getLinkedinApiToken();
      resetLinkedinApiToken();
      const newToken = getLinkedinApiToken();
      expect(newToken).not.toBe(oldToken);
    });
  });
});

describe('extension liveness', () => {
  function makeReq(
    method: string,
    urlStr: string,
    origin?: string,
    extraHeaders?: Record<string, string>
  ) {
    return {
      method,
      url: urlStr,
      headers: { origin: origin || '', ...extraHeaders },
      on: vi.fn(),
      socket: { remoteAddress: '127.0.0.1' },
    };
  }

  function makeRes() {
    return {
      setHeader: vi.fn(),
      writeHead: vi.fn(),
      end: vi.fn(),
    };
  }

  const handlers = {
    createContact: mockCreateContact,
    searchByLinkedinUrl: mockSearchByLinkedinUrl,
    searchByName: mockSearchByName,
    updateContact: mockUpdateContact,
  };

  afterEach(() => {
    vi.useRealTimers();
  });

  it('recordExtensionContact makes isExtensionConnected true within the window', () => {
    recordExtensionContact();
    const t = getLastExtensionContactAt();
    expect(t).not.toBeNull();
    expect(isExtensionConnected(t!)).toBe(true);
    expect(isExtensionConnected(t! + EXTENSION_CONTACT_WINDOW_MS - 1)).toBe(
      true
    );
  });

  it('isExtensionConnected goes false once the window elapses', () => {
    recordExtensionContact();
    const t = getLastExtensionContactAt()!;
    expect(isExtensionConnected(t + EXTENSION_CONTACT_WINDOW_MS + 1)).toBe(
      false
    );
  });

  it('stamps liveness for a genuine chrome-extension request', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));

    const req = makeReq(
      'GET',
      '/api/linkedin/health',
      'chrome-extension://abc'
    );
    const url = new URL('http://localhost:8080/api/linkedin/health');
    routeLinkedinApi(req as any, makeRes() as any, url, handlers);

    expect(getLastExtensionContactAt()).toBe(Date.now());
    expect(isExtensionConnected()).toBe(true);
  });

  it('does NOT stamp liveness for the app self-ping (no Origin)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));

    // Extension contact first — establishes a known timestamp.
    const extReq = makeReq(
      'GET',
      '/api/linkedin/health',
      'chrome-extension://abc'
    );
    const url = new URL('http://localhost:8080/api/linkedin/health');
    routeLinkedinApi(extReq as any, makeRes() as any, url, handlers);
    const stampedAt = getLastExtensionContactAt();

    // Advance time, then a no-Origin self-ping (as the main process issues).
    vi.advanceTimersByTime(30_000);
    const selfPing = makeReq('GET', '/api/linkedin/health');
    routeLinkedinApi(selfPing as any, makeRes() as any, url, handlers);

    // Timestamp is unchanged — the self-ping did not count as extension contact.
    expect(getLastExtensionContactAt()).toBe(stampedAt);
  });
});

// ---------------------------------------------------------------------------
// Story 57.2 — capture-diagnostics snapshot push
// ---------------------------------------------------------------------------

describe('diagnostics snapshot push (Story 57.2)', () => {
  function validSnapshot(overrides: Record<string, unknown> = {}) {
    return {
      schema_version: 1,
      window: 50,
      counts: { voyager: 41, dom: 7, manual_edit: 2 },
      selector_failures: 1,
      queue_depth: 3,
      overflow: {
        total_dropped: 12,
        last_dropped_count: 3,
        last_overflow_at: 1_700_000_000_000,
      },
      ...overrides,
    };
  }

  /** Stands in for the settings-backed sink: one latest-wins JSON row. */
  function createSink() {
    let stored: any = null;
    const save = vi.fn(async (snapshot: any) => {
      stored = snapshot;
    });
    return { save, read: () => stored };
  }

  describe('handleDiagnosticsReport', () => {
    it('persists a valid snapshot with a server-stamped received_at', async () => {
      const sink = createSink();
      const before = Date.now();

      const result = await handleDiagnosticsReport(validSnapshot(), sink.save);

      expect(result.status).toBe(200);
      expect(result.body.success).toBe(true);
      const stored = sink.read();
      expect(stored.counts).toEqual({ voyager: 41, dom: 7, manual_edit: 2 });
      expect(stored.queue_depth).toBe(3);
      expect(stored.received_at).toBeGreaterThanOrEqual(before);
    });

    it('rejects an invalid snapshot with 400 and leaves the prior one intact', async () => {
      const sink = createSink();
      await handleDiagnosticsReport(validSnapshot(), sink.save);
      const priorReceivedAt = sink.read().received_at;

      // Negative count — outside the bounded, non-negative contract.
      const result = await handleDiagnosticsReport(
        validSnapshot({ counts: { voyager: -1, dom: 0, manual_edit: 0 } }),
        sink.save
      );

      expect(result.status).toBe(400);
      expect(result.body.success).toBe(false);
      expect(sink.save).toHaveBeenCalledTimes(1); // no second write
      expect(sink.read().counts.voyager).toBe(41);
      expect(sink.read().received_at).toBe(priorReceivedAt);
    });

    it('rejects an unknown schema_version and unknown keys', async () => {
      const sink = createSink();

      const versioned = await handleDiagnosticsReport(
        validSnapshot({ schema_version: 2 }),
        sink.save
      );
      expect(versioned.status).toBe(400);

      const extraKey = await handleDiagnosticsReport(
        validSnapshot({ per_contact_rows: [{ name: 'Ada' }] }),
        sink.save
      );
      expect(extraKey.status).toBe(400);
      expect(sink.save).not.toHaveBeenCalled();
    });

    it('answers 503 (not a false 200) when no sink is wired', async () => {
      const result = await handleDiagnosticsReport(validSnapshot(), null);
      expect(result.status).toBe(503);
      expect(result.body.success).toBe(false);
    });
  });

  describe('POST /api/linkedin/diagnostics routing', () => {
    function createMockRes() {
      let statusCode = 0;
      let body = '';
      return {
        setHeader() {
          // no-op
        },
        writeHead(code: number) {
          statusCode = code;
        },
        end(data?: string) {
          body = data || '';
        },
        getStatusCode: () => statusCode,
        getBody: () => body,
      };
    }

    function createPostReq(payload: unknown, token?: string) {
      const raw = Buffer.from(JSON.stringify(payload));
      return {
        method: 'POST',
        url: '/api/linkedin/diagnostics',
        headers: {
          origin: 'chrome-extension://abc123',
          ...(token ? { 'x-pf-token': token } : {}),
        },
        // Unique per-test socket key so the shared sliding-window rate
        // limiter can't leak between cases.
        socket: {
          remoteAddress: `10.0.0.${Math.floor(Math.random() * 250) + 1}`,
        },
        on(event: string, cb: (...args: any[]) => void) {
          if (event === 'data') cb(raw);
          if (event === 'end') cb();
          return this;
        },
        destroy() {
          // no-op
        },
      };
    }

    const url = new URL('http://localhost:8080/api/linkedin/diagnostics');

    function baseHandlers(saveDiagnostics?: any) {
      return {
        createContact: mockCreateContact,
        searchByLinkedinUrl: mockSearchByLinkedinUrl,
        searchByName: mockSearchByName,
        updateContact: mockUpdateContact,
        saveDiagnostics,
      };
    }

    it('persists an authenticated push and reports success', async () => {
      const sink = createSink();
      const req = createPostReq(validSnapshot(), getLinkedinApiToken());
      const res = createMockRes();

      const handled = routeLinkedinApi(
        req as any,
        res as any,
        url,
        baseHandlers(sink.save) as any
      );
      expect(handled).toBe(true);

      await vi.waitFor(() => expect(res.getStatusCode()).toBe(200));
      expect(JSON.parse(res.getBody()).success).toBe(true);
      expect(sink.read().schema_version).toBe(1);
    });

    it('returns 400 for an invalid payload without touching the prior snapshot', async () => {
      const sink = createSink();
      await handleDiagnosticsReport(validSnapshot(), sink.save);
      const prior = sink.read();

      const req = createPostReq({ nonsense: true }, getLinkedinApiToken());
      const res = createMockRes();
      routeLinkedinApi(
        req as any,
        res as any,
        url,
        baseHandlers(sink.save) as any
      );

      await vi.waitFor(() => expect(res.getStatusCode()).toBe(400));
      expect(sink.read()).toBe(prior);
    });

    it('returns 401 for an unauthenticated push and never reaches the sink', async () => {
      const sink = createSink();
      const req = createPostReq(validSnapshot());
      const res = createMockRes();

      routeLinkedinApi(
        req as any,
        res as any,
        url,
        baseHandlers(sink.save) as any
      );

      expect(res.getStatusCode()).toBe(401);
      expect(sink.save).not.toHaveBeenCalled();
    });
  });
});

// Helper to create mock IncomingMessage-like object
function createMockReq(chunks: Buffer[]) {
  return {
    on(event: string, cb: (...args: any[]) => void) {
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
    destroy() {
      // no-op — mirrors IncomingMessage.destroy()
    },
  };
}
