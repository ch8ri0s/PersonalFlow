// @vitest-environment node
/**
 * Integration test for LinkedIn plugin route dispatch.
 *
 * Exercises the production path where the shared oauthCallbackServer routes
 * /api/linkedin/* requests to the handler that the LinkedIn plugin registers
 * via registerRouteHandler. Our contract e2e harness bypasses the shared
 * server and boots a standalone http.createServer, so if the registry logic
 * in oauthCallbackServer.ts regresses we'd never catch it there.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import http from 'node:http';

// Provide an electron stub before importing the server (the real module
// imports BrowserWindow from 'electron').
vi.mock('electron', () => ({
  BrowserWindow: vi.fn(),
  app: {
    getPath: vi.fn(() => '/tmp'),
    getVersion: vi.fn(() => '1.0.0-test'),
  },
}));

import {
  registerRouteHandler,
  unregisterRouteHandler,
  startOAuthCallbackServer,
  stopOAuthCallbackServer,
} from '../../../src/electron/oauthCallbackServer';
import {
  getLinkedinApiToken,
  resetLinkedinApiToken,
  routeLinkedinApi,
} from '../../../src/plugins/linkedin/server/linkedinApiServer';

// ──────────────────────────────────────────────────────────────────────────────

const LINKEDIN_PREFIX = '/api/linkedin/';

function getJson(
  port: number,
  path: string,
  headers: Record<string, string> = {}
): Promise<{ status: number; body: any; raw: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path, method: 'GET', headers },
      (res) => {
        let data = '';
        res.on('data', (chunk: Buffer) => (data += chunk.toString()));
        res.on('end', () => {
          let parsed: any = null;
          try {
            parsed = data ? JSON.parse(data) : null;
          } catch {
            parsed = null; // non-JSON response (e.g. OAuth server HTML)
          }
          resolve({ status: res.statusCode ?? 0, body: parsed, raw: data });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

describe('LinkedIn plugin route dispatch via shared oauthCallbackServer', () => {
  let port: number;
  let previousOAuthPort: string | undefined;

  const createContact = vi.fn();
  const updateContact = vi.fn();
  const searchByLinkedinUrl = vi.fn().mockResolvedValue(null);
  const searchByName = vi.fn().mockResolvedValue([]);

  beforeAll(async () => {
    previousOAuthPort = process.env.OAUTH_CALLBACK_PORT;
    process.env.OAUTH_CALLBACK_PORT = '0'; // OS-assigned ephemeral port

    stopOAuthCallbackServer();
    resetLinkedinApiToken();

    // Minimal BrowserWindow shape required by startOAuthCallbackServer.
    const windowMock = {
      isDestroyed: () => false,
      webContents: { getURL: () => 'app://localhost/', send: vi.fn() },
      loadURL: vi.fn().mockResolvedValue(undefined),
      focus: vi.fn(),
    } as unknown as import('electron').BrowserWindow;

    port = await startOAuthCallbackServer(windowMock);

    // Register the real LinkedIn route handler on the shared server —
    // exactly as src/plugins/linkedin/index.ts:46 does in production.
    registerRouteHandler(LINKEDIN_PREFIX, (req, res, url) =>
      routeLinkedinApi(req, res, url, {
        createContact,
        updateContact,
        searchByLinkedinUrl,
        searchByName,
      })
    );
  });

  afterAll(() => {
    unregisterRouteHandler(LINKEDIN_PREFIX);
    stopOAuthCallbackServer();
    if (previousOAuthPort === undefined) {
      delete process.env.OAUTH_CALLBACK_PORT;
    } else {
      process.env.OAUTH_CALLBACK_PORT = previousOAuthPort;
    }
    resetLinkedinApiToken();
  });

  it('dispatches GET /api/linkedin/health to the LinkedIn handler and returns {status: ok}', async () => {
    const res = await getJson(port, '/api/linkedin/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('dispatches GET /api/linkedin/auth only for chrome-extension:// origins', async () => {
    const withoutOrigin = await getJson(port, '/api/linkedin/auth');
    expect(withoutOrigin.status).toBe(403);

    const withWebOrigin = await getJson(port, '/api/linkedin/auth', {
      Origin: 'https://www.linkedin.com',
    });
    expect(withWebOrigin.status).toBe(403);

    const withExtensionOrigin = await getJson(port, '/api/linkedin/auth', {
      Origin: 'chrome-extension://abcdef1234567890abcdef1234567890',
    });
    expect(withExtensionOrigin.status).toBe(200);
    expect(withExtensionOrigin.body.token).toBe(getLinkedinApiToken());
  });

  it('returns 404 for /api/linkedin/unknown (handler reached but route miss)', async () => {
    // Token required — use the real token so we exercise the authenticated
    // branch of routeLinkedinApi.
    const res = await getJson(port, '/api/linkedin/unknown', {
      'X-PF-Token': getLinkedinApiToken(),
    });
    expect(res.status).toBe(404);
  });

  it('still serves /oauth/callback through the same server (co-existence)', async () => {
    const res = await getJson(port, '/oauth/callback?code=abc');
    // Missing state → 400, but the point is the response came from the OAuth
    // branch, not the LinkedIn branch.
    expect(res.status).toBe(400);
  });

  it('stops dispatching after unregisterRouteHandler (plugin unload)', async () => {
    unregisterRouteHandler(LINKEDIN_PREFIX);
    const res = await getJson(port, '/api/linkedin/health');
    expect(res.status).toBe(404);
    // Re-register so afterAll unregister is idempotent.
    registerRouteHandler(LINKEDIN_PREFIX, (req, res, url) =>
      routeLinkedinApi(req, res, url, {
        createContact,
        updateContact,
        searchByLinkedinUrl,
        searchByName,
      })
    );
  });
});
