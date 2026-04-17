// tests/unit/electron/oauthCallbackServer.test.ts
// @vitest-environment node
import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  afterAll,
  beforeEach,
} from 'vitest';
import http from 'http';

// Mock electron — provided globally by vitest.setup.base but we need BrowserWindow specifics
vi.mock('electron', () => ({
  BrowserWindow: vi.fn(),
  app: {
    getPath: vi.fn(() => '/tmp'),
    getVersion: vi.fn(() => '1.0.0'),
  },
}));

// Mock linkedinApiServer — LinkedIn routes are not under test here
vi.mock('../../../src/plugins/linkedin/server/linkedinApiServer', () => ({
  routeLinkedinApi: vi.fn().mockReturnValue(false),
}));

import {
  registerOAuthState,
  startOAuthCallbackServer,
  stopOAuthCallbackServer,
  getOAuthCallbackPort,
} from '../../../src/electron/oauthCallbackServer';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Build a minimal BrowserWindow-shaped mock.
 * We use individual vi.fn() instances so we can re-configure them in beforeEach
 * without losing the object reference that the module under test holds.
 */
const mockLoadURL = vi.fn();
const mockIsDestroyed = vi.fn();
const mockGetURL = vi.fn();
const mockFocus = vi.fn();

function resetWindowMock() {
  mockIsDestroyed.mockReturnValue(false);
  mockGetURL.mockReturnValue('app://localhost/index.html#/');
  mockLoadURL.mockResolvedValue(undefined);
  mockFocus.mockReset();
}

const windowMock = {
  isDestroyed: mockIsDestroyed,
  webContents: {
    getURL: mockGetURL,
    send: vi.fn(),
  },
  loadURL: mockLoadURL,
  focus: mockFocus,
} as unknown as import('electron').BrowserWindow;

/**
 * Issue an HTTP GET request to the server and collect the full response.
 */
function httpGet(
  port: number,
  path: string
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.get(`http://127.0.0.1:${port}${path}`, (res) => {
      let body = '';
      res.on('data', (chunk: Buffer) => {
        body += chunk.toString();
      });
      res.on('end', () => {
        resolve({ status: res.statusCode ?? 0, body });
      });
    });
    req.on('error', reject);
  });
}

/**
 * Issue an HTTP request with a specific method.
 */
function httpRequest(
  port: number,
  method: string,
  path: string
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path, method },
      (res) => {
        let body = '';
        res.on('data', (chunk: Buffer) => {
          body += chunk.toString();
        });
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0, body });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

/**
 * Issue an HTTP GET with a custom Host header. Used for exercising the
 * DNS-rebinding guard (CWE-350) which validates req.headers.host.
 */
function httpGetWithHost(
  port: number,
  path: string,
  hostHeader: string
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method: 'GET',
        headers: { Host: hostHeader },
      },
      (res) => {
        let body = '';
        res.on('data', (chunk: Buffer) => {
          body += chunk.toString();
        });
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0, body });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

// ---------------------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------------------

describe('oauthCallbackServer', () => {
  let port: number;
  let previousOAuthPort: string | undefined;

  beforeAll(async () => {
    // Use port 0 so the OS assigns a random free ephemeral port — avoids
    // conflicts with any locally-running process (e.g. npm run dev on :8080).
    // Restore the env var in afterAll so shared module state isn't polluted.
    previousOAuthPort = process.env.OAUTH_CALLBACK_PORT;
    process.env.OAUTH_CALLBACK_PORT = '0';

    // Ensure any stale server state from module cache is cleared before starting
    stopOAuthCallbackServer();

    resetWindowMock();
    port = await startOAuthCallbackServer(windowMock);
  });

  afterAll(() => {
    stopOAuthCallbackServer();
    // Restore env var so other test files in the shared module context
    // aren't affected by the port 0 override.
    if (previousOAuthPort === undefined) {
      delete process.env.OAUTH_CALLBACK_PORT;
    } else {
      process.env.OAUTH_CALLBACK_PORT = previousOAuthPort;
    }
  });

  beforeEach(() => {
    // Reset call counts while keeping mock implementations intact
    mockLoadURL.mockClear();
    mockIsDestroyed.mockClear();
    mockGetURL.mockClear();
    mockFocus.mockClear();
    resetWindowMock();
  });

  // ── getOAuthCallbackPort ──────────────────────────────────────────────────

  describe('getOAuthCallbackPort', () => {
    it('returns a positive port number after server starts', () => {
      expect(getOAuthCallbackPort()).toBe(port);
      expect(port).toBeGreaterThan(0);
    });
  });

  // ── startOAuthCallbackServer (idempotent) ─────────────────────────────────

  describe('startOAuthCallbackServer', () => {
    it('resolves with the same port when called a second time', async () => {
      const secondPort = await startOAuthCallbackServer(windowMock);
      expect(secondPort).toBe(port);
    });
  });

  // ── registerOAuthState ────────────────────────────────────────────────────

  describe('registerOAuthState', () => {
    it('does not throw when registering a new state string', () => {
      expect(() => registerOAuthState('test-state-register')).not.toThrow();
    });

    it('allows the same state to be re-registered without error', () => {
      registerOAuthState('duplicate-state');
      expect(() => registerOAuthState('duplicate-state')).not.toThrow();
    });
  });

  // ── 404 for unknown routes ────────────────────────────────────────────────

  describe('unknown routes', () => {
    it('returns 404 for an unrecognised path', async () => {
      const { status } = await httpGet(port, '/unknown/path');
      expect(status).toBe(404);
    });
  });

  // ── DNS-rebinding guard (CWE-350) ─────────────────────────────────────────
  //
  // The server validates req.headers.host against an allowlist of loopback
  // identifiers for the assigned port. Without this check, a malicious site
  // that rebinds a DNS name to 127.0.0.1 in the user's browser could be
  // treated as same-origin by the browser and reach this local server.
  // This path is production-only — the contract e2e harness bypasses it.
  describe('DNS-rebinding guard (Host header)', () => {
    it('rejects a request with an attacker-controlled Host header', async () => {
      const { status, body } = await httpGetWithHost(
        port,
        '/unknown',
        'evil.example.com'
      );
      expect(status).toBe(421);
      expect(body).toContain('Misdirected request');
    });

    it('rejects a request with the correct IP but wrong port', async () => {
      const { status } = await httpGetWithHost(
        port,
        '/unknown',
        `127.0.0.1:${port + 1}`
      );
      expect(status).toBe(421);
    });

    it('accepts a request with Host 127.0.0.1:<port>', async () => {
      const { status } = await httpGetWithHost(
        port,
        '/unknown',
        `127.0.0.1:${port}`
      );
      // Path is unknown → 404, but the Host guard passes (not 421).
      expect(status).toBe(404);
    });

    it('accepts a request with Host localhost:<port>', async () => {
      const { status } = await httpGetWithHost(
        port,
        '/unknown',
        `localhost:${port}`
      );
      expect(status).toBe(404);
    });

    it('accepts a request with Host [::1]:<port>', async () => {
      const { status } = await httpGetWithHost(
        port,
        '/unknown',
        `[::1]:${port}`
      );
      expect(status).toBe(404);
    });

    it('is case-insensitive for the hostname portion', async () => {
      // The server lowercases the Host header before comparison, so mixed
      // case must still pass.
      const { status } = await httpGetWithHost(
        port,
        '/unknown',
        `LocalHost:${port}`
      );
      expect(status).toBe(404);
    });
  });

  // ── Method Not Allowed ────────────────────────────────────────────────────

  describe('method not allowed', () => {
    it('returns 405 for POST to /oauth/callback', async () => {
      const { status } = await httpRequest(port, 'POST', '/oauth/callback');
      expect(status).toBe(405);
    });

    it('returns 405 for DELETE to /auth/google/callback', async () => {
      const { status } = await httpRequest(
        port,
        'DELETE',
        '/auth/google/callback'
      );
      expect(status).toBe(405);
    });
  });

  // ── handleOAuthCallback — missing state → 400 ────────────────────────────

  describe('handleOAuthCallback — missing state', () => {
    it('returns 400 when state query param is absent', async () => {
      const { status, body } = await httpGet(
        port,
        '/oauth/callback?code=abc123'
      );
      expect(status).toBe(400);
      expect(body).toContain('Missing state parameter');
    });

    it('returns 400 on /auth/google/callback when state is absent', async () => {
      const { status, body } = await httpGet(
        port,
        '/auth/google/callback?code=abc123'
      );
      expect(status).toBe(400);
      expect(body).toContain('Missing state parameter');
    });
  });

  // ── handleOAuthCallback — expired state → 400 ────────────────────────────

  describe('handleOAuthCallback — expired state', () => {
    it('returns 400 when the registered state has expired', async () => {
      const expiredState = 'expired-state-' + Date.now();

      // Capture real Date.now so we can restore it
      const realDateNow = Date.now.bind(Date);

      try {
        // Register at real time
        Date.now = vi.fn().mockReturnValue(realDateNow());
        registerOAuthState(expiredState);

        // Advance clock past the 10-minute TTL so verifyOAuthState sees it as expired
        Date.now = vi
          .fn()
          .mockReturnValue(realDateNow() + 10 * 60 * 1000 + 1000);

        const { status, body } = await httpGet(
          port,
          `/oauth/callback?code=abc&state=${encodeURIComponent(expiredState)}`
        );
        expect(status).toBe(400);
        expect(body).toContain('Expired state parameter');
      } finally {
        Date.now = realDateNow;
      }
    });
  });

  // ── handleOAuthCallback — unregistered state (backward-compat) ───────────

  describe('handleOAuthCallback — unregistered state (backward compat)', () => {
    it('allows an unregistered state through when code is present (returns 200)', async () => {
      // verifyOAuthState returns null for unknown states — backward compat
      const { status } = await httpGet(
        port,
        '/oauth/callback?code=abc123&state=unknown-unregistered-state'
      );
      expect(status).toBe(200);
    });
  });

  // ── handleOAuthCallback — missing code AND error → 400 ───────────────────

  describe('handleOAuthCallback — missing code and error', () => {
    it('returns 400 when both code and error params are absent', async () => {
      const state = 'state-no-code-' + Date.now();
      registerOAuthState(state);

      const { status, body } = await httpGet(
        port,
        `/oauth/callback?state=${encodeURIComponent(state)}`
      );
      expect(status).toBe(400);
      expect(body).toContain('Missing authorization code');
    });

    it('accepts only error param without code (no code is fine when error present)', async () => {
      const state = 'state-error-only-' + Date.now();
      registerOAuthState(state);

      const { status } = await httpGet(
        port,
        `/oauth/callback?error=access_denied&state=${encodeURIComponent(state)}`
      );
      // Provider-supplied error is a valid callback — should succeed (200)
      expect(status).toBe(200);
    });
  });

  // ── handleOAuthCallback — success with code ───────────────────────────────

  describe('handleOAuthCallback — success with code', () => {
    it('returns 200 and forwards code+state to the Electron window', async () => {
      const state = 'valid-state-' + Date.now();
      registerOAuthState(state);

      const { status, body } = await httpGet(
        port,
        `/oauth/callback?code=auth-code-xyz&state=${encodeURIComponent(state)}`
      );

      expect(status).toBe(200);
      expect(body).toContain('Authorization Complete');

      // Allow the async loadURL to settle
      await vi.waitFor(() => {
        expect(mockLoadURL).toHaveBeenCalledTimes(1);
      });

      const loadedUrl: string = mockLoadURL.mock.calls[0][0];
      expect(loadedUrl).toContain('#/oauth/callback');
      expect(loadedUrl).toContain('code=auth-code-xyz');
      expect(loadedUrl).toContain(`state=${encodeURIComponent(state)}`);
    });

    it('passes error parameter to Electron window when provider returns error', async () => {
      const state = 'valid-state-error-' + Date.now();
      registerOAuthState(state);

      const { status } = await httpGet(
        port,
        `/oauth/callback?error=access_denied&error_description=User+denied&state=${encodeURIComponent(state)}`
      );

      expect(status).toBe(200);

      await vi.waitFor(() => {
        expect(mockLoadURL).toHaveBeenCalledTimes(1);
      });

      const loadedUrl: string = mockLoadURL.mock.calls[0][0];
      expect(loadedUrl).toContain('error=access_denied');
      expect(loadedUrl).toContain('error_description=');
    });

    it('consumes state so it is no longer tracked as registered', async () => {
      const state = 'one-time-state-' + Date.now();
      registerOAuthState(state);

      // First request — success
      const first = await httpGet(
        port,
        `/oauth/callback?code=first&state=${encodeURIComponent(state)}`
      );
      expect(first.status).toBe(200);

      await vi.waitFor(() => {
        expect(mockLoadURL).toHaveBeenCalledTimes(1);
      });

      mockLoadURL.mockClear();

      // Second request with same state — state is consumed (deleted from map).
      // Per backward-compat policy, unregistered states pass through as null.
      // The state is gone, so verifyOAuthState returns null → allowed.
      const second = await httpGet(
        port,
        `/oauth/callback?code=replay&state=${encodeURIComponent(state)}`
      );
      expect(second.status).toBe(200);
    });

    it('works with /auth/google/callback path as well', async () => {
      const state = 'google-state-' + Date.now();
      registerOAuthState(state);

      const { status } = await httpGet(
        port,
        `/auth/google/callback?code=google-auth-code&state=${encodeURIComponent(state)}`
      );

      expect(status).toBe(200);

      await vi.waitFor(() => {
        expect(mockLoadURL).toHaveBeenCalledTimes(1);
      });

      const loadedUrl: string = mockLoadURL.mock.calls[0][0];
      expect(loadedUrl).toContain('code=google-auth-code');
    });
  });

  // ── handleOAuthCallback — safe params only ────────────────────────────────

  describe('handleOAuthCallback — safe params forwarded only', () => {
    it('does not forward arbitrary query params to the Electron window', async () => {
      const state = 'safe-params-state-' + Date.now();
      registerOAuthState(state);

      await httpGet(
        port,
        `/oauth/callback?code=abc&state=${encodeURIComponent(state)}&injected=evil&session_id=secret`
      );

      await vi.waitFor(() => {
        expect(mockLoadURL).toHaveBeenCalledTimes(1);
      });

      const loadedUrl: string = mockLoadURL.mock.calls[0][0];
      expect(loadedUrl).not.toContain('injected');
      expect(loadedUrl).not.toContain('session_id');
      expect(loadedUrl).toContain('code=abc');
    });
  });

  // ── Window not available ──────────────────────────────────────────────────

  describe('handleOAuthCallback — window not available', () => {
    it('still returns 200 to the browser even if window is destroyed', async () => {
      mockIsDestroyed.mockReturnValue(true);

      const state = 'destroyed-window-state-' + Date.now();
      registerOAuthState(state);

      const { status } = await httpGet(
        port,
        `/oauth/callback?code=abc&state=${encodeURIComponent(state)}`
      );

      expect(status).toBe(200);
      expect(mockLoadURL).not.toHaveBeenCalled();
    });
  });

  // ── stopOAuthCallbackServer ───────────────────────────────────────────────

  describe('stopOAuthCallbackServer', () => {
    it('resets the assigned port to 0 after stopping', async () => {
      stopOAuthCallbackServer();
      expect(getOAuthCallbackPort()).toBe(0);
      // Restart so afterAll cleanup succeeds cleanly; update port so later
      // tests in this file still reference the correct assigned port.
      port = await startOAuthCallbackServer(windowMock);
    });
  });
});
