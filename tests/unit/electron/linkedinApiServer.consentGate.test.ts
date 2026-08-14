// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Consent gate on the LinkedIn extension HTTP surface.
 *
 * Every knowledge-graph-touching route must refuse with 403 +
 * `code: 'consent_required'` until the user grants
 * `linkedin_extension_capture` consent in the app. `/health` and `/auth` stay
 * open so the extension can still report status and explain the refusal.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  routeLinkedinApi,
  getLinkedinApiToken,
} from '../../../src/plugins/linkedin/server/linkedinApiServer';
import { CAPTURE_CONSENT_REQUIRED_CODE } from '../../../src/plugins/linkedin/server/captureConsentGate';

const mockCreateContact = vi.fn();
const mockSearchByLinkedinUrl = vi.fn();
const mockSearchByName = vi.fn();
const mockUpdateContact = vi.fn();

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
    on: vi.fn((event: string, cb: (...args: any[]) => void) => {
      // Body-carrying routes must still resolve if they are ever reached —
      // a consent refusal is asserted by never getting that far.
      if (event === 'data') cb(Buffer.from('{}'));
      if (event === 'end') cb();
    }),
    destroy: vi.fn(),
    socket: { remoteAddress: '127.0.0.1' },
  };
}

const baseHandlers = () => ({
  createContact: mockCreateContact,
  searchByLinkedinUrl: mockSearchByLinkedinUrl,
  searchByName: mockSearchByName,
  updateContact: mockUpdateContact,
});

/** The five knowledge-graph-touching routes named in the gate contract. */
const GATED_ROUTES: Array<{ name: string; method: string; path: string }> = [
  { name: 'GET /lookup', method: 'GET', path: '/api/linkedin/lookup' },
  { name: 'GET /check', method: 'GET', path: '/api/linkedin/check' },
  { name: 'POST /contact', method: 'POST', path: '/api/linkedin/contact' },
  {
    name: 'POST /contacts/batch',
    method: 'POST',
    path: '/api/linkedin/contacts/batch',
  },
  {
    name: 'PUT /contact/:id',
    method: 'PUT',
    path: '/api/linkedin/contact/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  },
];

function call(
  method: string,
  path: string,
  handlers: any,
  { token = true, origin = 'chrome-extension://abc' } = {}
) {
  const req = createMockIncoming(
    method,
    path,
    origin,
    token ? { 'x-pf-token': getLinkedinApiToken() } : undefined
  );
  const res = createMockRes();
  const url = new URL(`http://localhost:8080${path}`);
  const handled = routeLinkedinApi(req as any, res as any, url, handlers);
  return { res, handled };
}

describe('LinkedIn API capture consent gate', () => {
  const ORIGINAL_ENV = process.env.PF_LINKEDIN_EXTENSION_IDS;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.PF_LINKEDIN_EXTENSION_IDS;
  });

  afterEach(() => {
    if (ORIGINAL_ENV === undefined) {
      delete process.env.PF_LINKEDIN_EXTENSION_IDS;
    } else {
      process.env.PF_LINKEDIN_EXTENSION_IDS = ORIGINAL_ENV;
    }
  });

  describe('consent absent', () => {
    const refusing = () => ({
      ...baseHandlers(),
      isCaptureConsentGranted: () => false,
    });

    it.each(GATED_ROUTES)(
      'refuses $name with 403 consent_required',
      ({ method, path }) => {
        const { res, handled } = call(method, path, refusing());

        expect(handled).toBe(true);
        expect(res.getStatusCode()).toBe(403);
        const body = JSON.parse(res.getBody());
        expect(body.success).toBe(false);
        expect(body.code).toBe(CAPTURE_CONSENT_REQUIRED_CODE);
        expect(body.error).toMatch(/Settings/);
      }
    );

    it('never reaches a knowledge-graph service on a refused route', () => {
      for (const route of GATED_ROUTES) {
        call(route.method, route.path, refusing());
      }
      expect(mockCreateContact).not.toHaveBeenCalled();
      expect(mockUpdateContact).not.toHaveBeenCalled();
      expect(mockSearchByName).not.toHaveBeenCalled();
      expect(mockSearchByLinkedinUrl).not.toHaveBeenCalled();
    });

    it('keeps GET /health reachable', () => {
      const { res, handled } = call('GET', '/api/linkedin/health', refusing(), {
        token: false,
      });

      expect(handled).toBe(true);
      expect(res.getStatusCode()).toBe(200);
      expect(JSON.parse(res.getBody())).toEqual({ status: 'ok' });
    });

    it('keeps GET /auth reachable so the extension can still fetch a token', () => {
      const { res, handled } = call('GET', '/api/linkedin/auth', refusing(), {
        token: false,
      });

      expect(handled).toBe(true);
      expect(res.getStatusCode()).toBe(200);
      expect(JSON.parse(res.getBody()).token).toBe(getLinkedinApiToken());
    });

    it('keeps the CORS preflight reachable', () => {
      const { res } = call('OPTIONS', '/api/linkedin/contact', refusing(), {
        token: false,
      });

      expect(res.getStatusCode()).toBe(204);
    });

    it('still answers 401 first when the token is missing (auth before consent)', () => {
      const { res } = call('POST', '/api/linkedin/contact', refusing(), {
        token: false,
      });

      expect(res.getStatusCode()).toBe(401);
    });

    it('still answers the unapproved-extension 403 rather than the consent 403', () => {
      const handlers = {
        ...refusing(),
        getApprovedExtensionIds: () => ['pinnedExt'],
      };

      const { res } = call('POST', '/api/linkedin/contact', handlers, {
        origin: 'chrome-extension://rogueExt',
      });

      expect(res.getStatusCode()).toBe(403);
      const body = JSON.parse(res.getBody());
      expect(body.code).toBeUndefined();
      expect(body.error).toMatch(/not approved/);
    });

    it('fails CLOSED when the consent read throws', () => {
      const handlers = {
        ...baseHandlers(),
        isCaptureConsentGranted: () => {
          throw new Error('settings unavailable');
        },
      };

      const { res } = call('POST', '/api/linkedin/contact', handlers);

      expect(res.getStatusCode()).toBe(403);
      expect(JSON.parse(res.getBody()).code).toBe(
        CAPTURE_CONSENT_REQUIRED_CODE
      );
      expect(mockCreateContact).not.toHaveBeenCalled();
    });

    it('fails CLOSED on a non-boolean truthy-ish consent read', () => {
      const handlers = {
        ...baseHandlers(),
        isCaptureConsentGranted: () => 'yes' as unknown as boolean,
      };

      const { res } = call('GET', '/api/linkedin/check', handlers);

      expect(res.getStatusCode()).toBe(403);
      expect(JSON.parse(res.getBody()).code).toBe(
        CAPTURE_CONSENT_REQUIRED_CODE
      );
    });
  });

  describe('consent granted', () => {
    const allowing = () => ({
      ...baseHandlers(),
      isCaptureConsentGranted: () => true,
    });

    beforeEach(() => {
      mockSearchByName.mockResolvedValue([]);
      mockSearchByLinkedinUrl.mockResolvedValue(null);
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
      mockUpdateContact.mockResolvedValue({
        success: true,
        data: { contact: { id: 'uuid-1' } },
      });
    });

    it.each(GATED_ROUTES)('lets $name through', ({ method, path }) => {
      const { res, handled } = call(method, path, allowing());

      expect(handled).toBe(true);
      // Whatever the route answers, it is NOT the consent refusal.
      const body = res.getBody() ? JSON.parse(res.getBody()) : {};
      expect(body.code).not.toBe(CAPTURE_CONSENT_REQUIRED_CODE);
    });

    it('reaches the lookup service', async () => {
      call('GET', '/api/linkedin/lookup?first_name=Jane&last_name=Doe', {
        ...allowing(),
      });
      await vi.waitFor(() => expect(mockSearchByName).toHaveBeenCalled());
    });

    it('re-closes the gate as soon as consent is revoked', () => {
      let granted = true;
      const handlers = {
        ...baseHandlers(),
        isCaptureConsentGranted: () => granted,
      };

      expect(
        call('GET', '/api/linkedin/check', handlers).res.getStatusCode()
      ).not.toBe(403);

      granted = false;

      const { res } = call('GET', '/api/linkedin/check', handlers);
      expect(res.getStatusCode()).toBe(403);
      expect(JSON.parse(res.getBody()).code).toBe(
        CAPTURE_CONSENT_REQUIRED_CODE
      );
    });
  });

  describe('handlers object WITHOUT the optional dependency', () => {
    it.each(GATED_ROUTES)(
      'behaves exactly as before on $name — no consent refusal',
      ({ method, path }) => {
        mockSearchByName.mockResolvedValue([]);
        mockSearchByLinkedinUrl.mockResolvedValue(null);

        const { res, handled } = call(method, path, baseHandlers());

        expect(handled).toBe(true);
        const body = res.getBody() ? JSON.parse(res.getBody()) : {};
        expect(body.code).not.toBe(CAPTURE_CONSENT_REQUIRED_CODE);
      }
    );

    it('still returns 404 for an unknown route', () => {
      const { res } = call('GET', '/api/linkedin/unknown', baseHandlers());
      expect(res.getStatusCode()).toBe(404);
    });
  });
});
