// SPDX-License-Identifier: EUPL-1.2
/**
 * OAuth Callback Server
 * Lightweight HTTP server to handle OAuth redirects
 * Forwards callbacks to the main Electron window
 *
 * SECURITY NOTE: OAuth requires fixed, pre-registered redirect URIs
 * We use port 8080 by default (configurable via environment)
 * Falls back to port 8081, 8082 if 8080 is occupied
 */

import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { URL } from 'node:url';
import { BrowserWindow } from 'electron';
import { logger } from '../utils/logger';
import { areAllHidden } from '../shared/hiddenSources';

/**
 * AD-31 (Story 89.1): the sources this server serves — the LinkedIn
 * extension's `/api/linkedin/*` routes and the legacy Google
 * `/oauth/callback` route used by Gmail and Google Calendar.
 */
export const OAUTH_CALLBACK_SERVER_SOURCES = [
  'gmail',
  'calendar',
  'linkedin',
] as const;

let server: ReturnType<typeof createServer> | null = null;
let mainWindow: BrowserWindow | null = null;
let assignedPort: number = 0;

// --- Dynamic route registration (Story 35.1) ---
// Plugins register route prefixes via registerRouteHandler/unregisterRouteHandler.
// The server iterates registered prefixes and delegates to the first match.
const routeHandlers = new Map<
  string,
  (req: IncomingMessage, res: ServerResponse, url: URL) => boolean | void
>();

/**
 * Register a route handler for a URL prefix (e.g. '/api/linkedin/').
 * Called by plugins during onLoad.
 */
export function registerRouteHandler(
  prefix: string,
  handler: (
    req: IncomingMessage,
    res: ServerResponse,
    url: URL
  ) => boolean | void
): void {
  routeHandlers.set(prefix, handler);
  logger.info(`Route handler registered for prefix: ${prefix}`);
}

/**
 * Unregister a route handler. Called by plugins during onUnload.
 */
export function unregisterRouteHandler(prefix: string): void {
  routeHandlers.delete(prefix);
  logger.info(`Route handler unregistered for prefix: ${prefix}`);
}

// Pending OAuth state tokens — maps crypto-random state → expiry timestamp (ms).
const pending_oauth_states = new Map<string, number>();
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

/**
 * Register a new crypto-random OAuth state before starting a flow.
 * Call this when constructing the authorization URL.
 */
export function registerOAuthState(state: string): void {
  pending_oauth_states.set(state, Date.now() + OAUTH_STATE_TTL_MS);
  logger.debug('OAuth state registered', {
    state: state.substring(0, 8) + '...',
  });
}

// LinkedIn services removed — now registered dynamically via registerRouteHandler (Story 35.1)

/**
 * OAuth ports to try in order.
 * Read lazily so tests can set OAUTH_CALLBACK_PORT=0 to get an OS-assigned
 * ephemeral port, avoiding conflicts with locally-running dev servers.
 */
function getOAuthPorts(): number[] {
  const primary = parseInt(process.env.OAUTH_CALLBACK_PORT || '8080');
  // Port 0 means "let the OS pick" — no fallbacks needed
  return primary === 0 ? [0] : [primary, 8081, 8082];
}

/**
 * Start OAuth callback server on a fixed port (required for OAuth)
 * @param window - Main Electron window
 * @returns Promise<number> - The assigned port number
 */
export function startOAuthCallbackServer(
  window: BrowserWindow
): Promise<number> {
  return new Promise((resolve, reject) => {
    mainWindow = window;

    if (server && assignedPort > 0) {
      logger.warn('OAuth callback server already running', {
        port: assignedPort,
      });
      resolve(assignedPort);
      return;
    }

    server = createServer((req: IncomingMessage, res: ServerResponse) => {
      // DNS-rebinding protection (CWE-350): reject requests whose Host header
      // does not match one of the loopback identifiers for our assigned port.
      // Without this check, a browser tab pointed at an attacker-controlled
      // domain that rebinds to 127.0.0.1 would be treated as same-origin by
      // the browser and could reach this local-only server.
      const rawHost = String(req.headers.host || '').toLowerCase();
      const allowedHosts = new Set([
        `127.0.0.1:${assignedPort}`,
        `[::1]:${assignedPort}`,
        `localhost:${assignedPort}`,
      ]);
      if (!allowedHosts.has(rawHost)) {
        logger.warn('Rejected request with unexpected Host header', {
          host: rawHost,
          path: req.url,
        });
        res.writeHead(421, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Misdirected request' }));
        return;
      }

      const url = new URL(req.url || '', `http://127.0.0.1:${assignedPort}`);

      // Dynamic route dispatch — plugins register prefixes via registerRouteHandler (Story 35.1)
      for (const [prefix, handler] of routeHandlers) {
        if (url.pathname.startsWith(prefix)) {
          try {
            const handled = handler(req, res, url);
            if (handled !== false) return;
          } catch (error) {
            logger.warn(`Route handler error for prefix ${prefix}`, {
              error: (error as Error).message,
            });
            res.writeHead(503, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                success: false,
                error: 'PersonalFLOW services not yet initialized',
              })
            );
            return;
          }
        }
      }

      // Existing OAuth routes — only accept GET
      if (req.method !== 'GET') {
        res.writeHead(405, { 'Content-Type': 'text/html', Allow: 'GET' });
        res.end('<html><body><h1>405 Method Not Allowed</h1></body></html>');
        return;
      }

      // Handle both /oauth/callback and /auth/google/callback paths
      if (
        url.pathname === '/oauth/callback' ||
        url.pathname === '/auth/google/callback'
      ) {
        handleOAuthCallback(url, res);
      } else {
        // Return 404 for other paths
        res.writeHead(404, { 'Content-Type': 'text/html' });
        res.end('<html><body><h1>404 Not Found</h1></body></html>');
      }
    });

    // Try ports in sequence
    tryPorts(getOAuthPorts(), 0, resolve, reject);
  });
}

/**
 * AD-31 (Story 89.1): the server only serves hidden sources (the LinkedIn
 * extension's routes and the legacy Google callback), so it starts only while
 * one of them is visible. Resolves to the port, or `null` when not started.
 */
export async function startOAuthCallbackServerForVisibleSources(
  window: BrowserWindow
): Promise<number | null> {
  if (areAllHidden(OAUTH_CALLBACK_SERVER_SOURCES)) {
    logger.info(
      'OAuth callback server not started: every source it serves is hidden'
    );
    return null;
  }
  const port = await startOAuthCallbackServer(window);
  logger.info('OAuth callback server started', { port });
  return port;
}

/**
 * Try to bind to ports in sequence
 */
function tryPorts(
  ports: number[],
  index: number,
  resolve: (port: number) => void,
  reject: (error: Error) => void
): void {
  if (index >= ports.length) {
    reject(
      new Error(
        `Failed to bind OAuth callback server - all ports occupied (${ports.join(', ')})`
      )
    );
    return;
  }

  const port = ports[index];

  server!.once('error', (error: Error & { code?: string }) => {
    if (error.code === 'EADDRINUSE') {
      logger.warn('Port is in use, trying next port', { port });
      tryPorts(ports, index + 1, resolve, reject);
    } else {
      logger.error('OAuth callback server error', {
        error: error.message,
        code: error.code,
      });
      reject(error);
    }
  });

  server!.listen(port, '127.0.0.1', () => {
    // When port 0 is requested, the OS assigns a random ephemeral port —
    // read the actual bound port from the server address.
    const addr = server!.address();
    assignedPort = typeof addr === 'object' && addr ? addr.port : port;
    logger.info(
      `OAuth callback server listening on http://127.0.0.1:${assignedPort}`
    );

    const oauthPorts = getOAuthPorts();
    if (port !== 0 && port !== oauthPorts[0]) {
      logger.warn(
        `⚠️  OAuth server using port ${assignedPort} instead of ${oauthPorts[0]}`
      );
      logger.warn(
        `⚠️  Make sure your OAuth redirect URI is configured for this port`
      );
    }

    resolve(assignedPort);
  });
}

/**
 * Get the currently assigned port
 * @returns The assigned port number, or 0 if server is not running
 */
export function getOAuthCallbackPort(): number {
  return assignedPort;
}

/**
 * Verify a registered OAuth state token. Returns null if valid (or unregistered
 * — backwards-compatible), or an error message if expired.
 * Consumes the state on success (one-time use).
 */
function verifyOAuthState(state: string): string | null {
  const expiry = pending_oauth_states.get(state);
  if (expiry === undefined) return null; // unregistered — allow (backward compat)
  pending_oauth_states.delete(state);
  if (Date.now() > expiry) return 'Expired state parameter.';
  return null;
}

/**
 * Handle OAuth callback and redirect to Electron app
 */
function handleOAuthCallback(url: URL, res: ServerResponse): void {
  try {
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const error = url.searchParams.get('error');

    logger.info('OAuth callback received', {
      hasCode: !!code,
      hasState: !!state,
      error: error || undefined,
    });

    // Validate required parameters before forwarding
    if (!state) {
      logger.error('OAuth callback rejected: missing state parameter');
      res.writeHead(400, { 'Content-Type': 'text/html; charset=UTF-8' });
      res.end(
        '<html><body><h1>400 Bad Request</h1><p>Missing state parameter.</p></body></html>'
      );
      return;
    }

    // Verify state was registered by our app (prevents CSRF)
    const state_error = verifyOAuthState(state);
    if (state_error) {
      logger.error('OAuth callback rejected: ' + state_error);
      res.writeHead(400, { 'Content-Type': 'text/html; charset=UTF-8' });
      res.end(
        `<html><body><h1>400 Bad Request</h1><p>${state_error}</p></body></html>`
      );
      return;
    }

    if (!code && !error) {
      logger.error(
        'OAuth callback rejected: missing both code and error parameters'
      );
      res.writeHead(400, { 'Content-Type': 'text/html; charset=UTF-8' });
      res.end(
        '<html><body><h1>400 Bad Request</h1><p>Missing authorization code.</p></body></html>'
      );
      return;
    }

    // Send success response to browser
    res.writeHead(200, { 'Content-Type': 'text/html; charset=UTF-8' });
    res.end(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="UTF-8">
          <title>Authorization Complete</title>
          <style>
            body {
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
              display: flex;
              align-items: center;
              justify-content: center;
              min-height: 100vh;
              margin: 0;
              background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            }
            .container {
              background: white;
              padding: 40px;
              border-radius: 10px;
              box-shadow: 0 10px 40px rgba(0,0,0,0.2);
              text-align: center;
              max-width: 400px;
            }
            h1 {
              color: #333;
              margin-bottom: 10px;
            }
            p {
              color: #666;
              margin-bottom: 20px;
            }
            .success-icon {
              font-size: 48px;
              margin-bottom: 20px;
            }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="success-icon">✓</div>
            <h1>Authorization Complete</h1>
            <p>You can close this window and return to the app.</p>
            <script>
              // Auto-close after 3 seconds
              setTimeout(() => window.close(), 3000);
            </script>
          </div>
        </body>
      </html>
    `);

    // Forward only code, state, and error params to Electron window (no extra params)
    if (mainWindow && !mainWindow.isDestroyed()) {
      const currentUrl = mainWindow.webContents.getURL();
      const baseUrl = currentUrl.split('#')[0];
      const safeParams = new URLSearchParams();
      if (code) safeParams.set('code', code);
      safeParams.set('state', state);
      if (error) safeParams.set('error', error);
      const errorDesc = url.searchParams.get('error_description');
      if (errorDesc) safeParams.set('error_description', errorDesc);
      const rendererUrl = `${baseUrl}#/oauth/callback?${safeParams.toString()}`;

      logger.info('Redirecting Electron window to OAuth callback');
      mainWindow.loadURL(rendererUrl).catch((loadError) => {
        logger.error('Failed to load OAuth callback URL', {
          error: (loadError as Error).message,
        });
      });
      mainWindow.focus();
    } else {
      logger.error('Main window not available for OAuth redirect');
    }
  } catch (error) {
    logger.error('Error handling OAuth callback', {
      error: (error as Error).message,
    });
    res.writeHead(500, { 'Content-Type': 'text/html' });
    res.end('<html><body><h1>500 Internal Server Error</h1></body></html>');
  }
}

/**
 * Stop OAuth callback server
 */
export function stopOAuthCallbackServer(): void {
  if (server) {
    server.close(() => {
      logger.info('OAuth callback server stopped', { port: assignedPort });
    });
    server = null;
    assignedPort = 0;
  }
  mainWindow = null;
}
