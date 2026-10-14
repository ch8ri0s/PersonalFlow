// SPDX-License-Identifier: EUPL-1.2
/**
 * OAuth Redirect Handler for Native Apps (RFC 8252 Compliant)
 *
 * Implements RFC 8252 requirements:
 * - Custom URI scheme redirects (com.personalflow.app://)
 * - Loopback interface redirects (http://127.0.0.1 with dynamic port)
 * - Secure state validation
 * - No embedded webviews (uses system browser)
 *
 * @see https://datatracker.ietf.org/doc/html/rfc8252
 */

import { app, dialog } from 'electron';
import * as http from 'node:http';
import { AddressInfo } from 'node:net';
import { logger } from '../../utils/logger';
import {
  LOOPBACK_BUSY_MESSAGE,
  LOOPBACK_SERVER_TIMEOUT_MS,
} from '../../shared/oauthLoopback';
import { parseLinkedinImportUrl } from '../../plugins/linkedin/linkedinDeepLinkHandler';

export interface OAuthCallbackData {
  code: string;
  state: string;
  error?: string;
  error_description?: string;
}

export type OAuthCallbackHandler = (data: OAuthCallbackData) => Promise<void>;

export interface RedirectServerConfig {
  /** Preferred port (0 for random) - RFC 8252 recommends dynamic ports */
  port?: number;
  /** Host to bind to - MUST be 127.0.0.1 or [::1] per RFC 8252 Section 8.3 */
  host?: '127.0.0.1' | '[::1]';
  /** Timeout in milliseconds to wait for callback */
  timeout?: number;
}

/**
 * OAuthRedirectHandler - RFC 8252 compliant OAuth redirect handling
 *
 * Supports two redirect methods per RFC 8252:
 * 1. Custom URI scheme (com.personalflow.app://) - Recommended for desktop apps
 * 2. Loopback interface (http://127.0.0.1 with dynamic port) - Fallback option
 */
export class OAuthRedirectHandler {
  private static instance: OAuthRedirectHandler;
  private readonly customScheme = 'com.personalflow.app';
  private readonly callbackHandlers: Map<string, OAuthCallbackHandler> =
    new Map();
  private loopbackServer: http.Server | null = null;
  private currentPort: number | null = null;
  private serverTimeoutHandle: ReturnType<typeof setTimeout> | null = null;
  private linkedinImportHandler:
    | ((contactData: Record<string, any>) => Promise<void>)
    | null = null;
  private pendingLinkedinImports: Record<string, any>[] = [];

  private constructor() {
    this.registerCustomScheme();
  }

  static getInstance(): OAuthRedirectHandler {
    if (!OAuthRedirectHandler.instance) {
      OAuthRedirectHandler.instance = new OAuthRedirectHandler();
    }
    return OAuthRedirectHandler.instance;
  }

  /**
   * Register custom URI scheme protocol (RFC 8252 Section 7.1)
   *
   * Must be called before app.ready for proper protocol registration
   * Format: com.personalflow.app://oauth/callback?code=xxx&state=yyy
   */
  private registerCustomScheme(): void {
    // Register protocol handler for custom scheme
    if (process.defaultApp) {
      // Development mode - register with electron executable
      if (process.argv.length >= 2) {
        app.setAsDefaultProtocolClient(this.customScheme, process.execPath, [
          process.argv[1],
        ]);
      }
    } else {
      // Production mode - register with app
      app.setAsDefaultProtocolClient(this.customScheme);
    }

    // Handle custom scheme URLs (macOS/Linux)
    app.on('open-url', (event, url) => {
      event.preventDefault();
      this.handleCustomSchemeCallback(url);
    });

    // Handle custom scheme URLs (Windows)
    // Second instance launched with protocol URL as argument
    const gotTheLock = app.requestSingleInstanceLock();

    if (!gotTheLock) {
      app.quit();
    } else {
      app.on('second-instance', (event, commandLine) => {
        // Windows: Find protocol URL in command line arguments
        const url = commandLine.find((arg) =>
          arg.startsWith(`${this.customScheme}://`)
        );
        if (url) {
          this.handleCustomSchemeCallback(url);
        }
      });
    }

    logger.info('OAuth custom URI scheme registered', {
      scheme: this.customScheme,
    });
  }

  /**
   * Get the custom URI scheme redirect URI
   *
   * RFC 8252 Section 7.1: Native apps should use custom URI schemes
   * Format: com.personalflow.app://oauth/callback
   */
  getCustomSchemeRedirectUri(): string {
    return `${this.customScheme}://oauth/callback`;
  }

  /**
   * Start loopback HTTP server for OAuth redirect (RFC 8252 Section 8.3)
   *
   * Requirements:
   * - MUST use loopback interface (127.0.0.1 or [::1])
   * - SHOULD use dynamic port selection (port 0)
   * - MUST NOT use 'localhost' (can resolve to remote addresses)
   *
   * @param config Server configuration
   * @returns The redirect URI to use (e.g., http://127.0.0.1:54321/callback)
   */
  async startLoopbackServer(
    config: RedirectServerConfig = {}
  ): Promise<string> {
    const {
      port = 0, // 0 = random port (RFC 8252 recommended)
      host = '127.0.0.1', // Loopback interface
      timeout = LOOPBACK_SERVER_TIMEOUT_MS,
    } = config;

    if (this.loopbackServer) {
      throw new Error(LOOPBACK_BUSY_MESSAGE);
    }

    return new Promise((resolve, reject) => {
      this.loopbackServer = http.createServer((req, res) => {
        this.handleLoopbackCallback(req, res);
      });

      this.loopbackServer.on('error', (err) => {
        logger.error('Loopback server error:', err);
        reject(err);
      });

      this.loopbackServer.listen(port, host, () => {
        const address = this.loopbackServer!.address() as AddressInfo;
        this.currentPort = address.port;

        const redirectUri = `http://${host}:${address.port}/callback`;
        logger.info('OAuth loopback server started', {
          redirectUri,
          port: address.port,
        });

        // Auto-shutdown after timeout
        this.serverTimeoutHandle = setTimeout(() => {
          this.serverTimeoutHandle = null;
          this.stopLoopbackServer();
        }, timeout);

        resolve(redirectUri);
      });
    });
  }

  /**
   * Stop the loopback HTTP server
   */
  stopLoopbackServer(): void {
    if (this.serverTimeoutHandle) {
      clearTimeout(this.serverTimeoutHandle);
      this.serverTimeoutHandle = null;
    }
    if (this.loopbackServer) {
      this.loopbackServer.close();
      this.loopbackServer = null;
      this.currentPort = null;
      logger.info('OAuth loopback server stopped');
    }
  }

  /**
   * Get current loopback redirect URI if server is running
   */
  getCurrentLoopbackRedirectUri(): string | null {
    if (this.currentPort) {
      return `http://127.0.0.1:${this.currentPort}/callback`;
    }
    return null;
  }

  /**
   * Register a callback handler for a specific state value
   *
   * @param state The OAuth state parameter
   * @param handler Callback to invoke when redirect is received
   */
  registerCallback(state: string, handler: OAuthCallbackHandler): void {
    this.callbackHandlers.set(state, handler);
    logger.debug('OAuth callback handler registered', {
      state: state.substring(0, 8) + '...',
    });
  }

  /**
   * Unregister a callback handler
   */
  unregisterCallback(state: string): void {
    this.callbackHandlers.delete(state);
  }

  /**
   * Handle custom URI scheme callback
   *
   * Format: com.personalflow.app://oauth/callback?code=xxx&state=yyy
   */
  private handleCustomSchemeCallback(url: string): void {
    try {
      logger.info('Received custom scheme callback', {
        url: url.substring(0, 50) + '...',
      });

      // Check for LinkedIn import deep link before OAuth processing
      const linkedinData = parseLinkedinImportUrl(url);
      if (linkedinData) {
        logger.info('Received LinkedIn import deep link');
        this.handleLinkedinImport(linkedinData);
        return;
      }

      const parsedUrl = new URL(url);
      const code = parsedUrl.searchParams.get('code');
      const state = parsedUrl.searchParams.get('state');
      const error = parsedUrl.searchParams.get('error');
      const errorDescription = parsedUrl.searchParams.get('error_description');

      if (!state) {
        logger.error('OAuth callback missing state parameter');
        return;
      }

      const handler = this.callbackHandlers.get(state);
      if (!handler) {
        logger.error('No handler registered for OAuth state', {
          state: state.substring(0, 8) + '...',
        });
        return;
      }

      // Invoke handler
      const callbackData: OAuthCallbackData = {
        code: code || '',
        state,
        error: error || undefined,
        error_description: errorDescription || undefined,
      };

      handler(callbackData)
        .then(() => {
          logger.info('OAuth callback handled successfully');
          this.unregisterCallback(state);
        })
        .catch((err) => {
          logger.error('OAuth callback handler error', {
            error: (err as Error).message,
          });
        });
    } catch (error) {
      logger.error('Error parsing custom scheme callback', {
        error: (error as Error).message,
      });
    }
  }

  /**
   * Handle loopback HTTP server callback
   *
   * Format: http://127.0.0.1:PORT/callback?code=xxx&state=yyy
   */
  private handleLoopbackCallback(
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): void {
    try {
      if (!req.url) {
        res.writeHead(400, { 'Content-Type': 'text/html' });
        res.end(
          '<html><body><h1>Bad Request</h1><p>Missing URL</p></body></html>'
        );
        return;
      }

      const url = new URL(req.url, `http://${req.headers.host}`);

      if (url.pathname !== '/callback') {
        res.writeHead(404, { 'Content-Type': 'text/html' });
        res.end('<html><body><h1>Not Found</h1></body></html>');
        return;
      }

      const code = url.searchParams.get('code');
      const state = url.searchParams.get('state');
      const error = url.searchParams.get('error');
      const errorDescription = url.searchParams.get('error_description');

      logger.info('Received loopback callback', {
        hasCode: !!code,
        hasState: !!state,
        hasError: !!error,
      });

      if (!state) {
        res.writeHead(400, { 'Content-Type': 'text/html' });
        res.end(
          '<html><body><h1>Error</h1><p>Missing state parameter</p></body></html>'
        );
        return;
      }

      const handler = this.callbackHandlers.get(state);
      if (!handler) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          '<html><head><meta charset="UTF-8"></head><body><h1>Error</h1><p>Invalid or expired OAuth state</p></body></html>'
        );
        return;
      }

      // Invoke handler before sending response so we can report actual success/failure
      const callbackData: OAuthCallbackData = {
        code: code || '',
        state,
        error: error || undefined,
        error_description: errorDescription || undefined,
      };

      handler(callbackData)
        .then(() => {
          logger.info('OAuth loopback callback handled successfully');
          this.unregisterCallback(state);

          // Send success response to browser after handler completes
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`
            <html>
              <head>
                <meta charset="UTF-8">
                <title>Authorization Successful</title>
              </head>
              <body style="font-family: system-ui; text-align: center; padding: 50px;">
                <h1>Authorization Successful</h1>
                <p>You can close this window and return to PersonalFLOW.</p>
                <script>setTimeout(() => window.close(), 2000);</script>
              </body>
            </html>
          `);

          // Stop server after successful callback
          setTimeout(() => this.stopLoopbackServer(), 1000);
        })
        .catch((err) => {
          logger.error('OAuth loopback callback handler error', {
            error: (err as Error).message,
          });
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`
            <html>
              <head>
                <meta charset="UTF-8">
                <title>Authorization Failed</title>
              </head>
              <body style="font-family: system-ui; text-align: center; padding: 50px;">
                <h1>Authorization Failed</h1>
                <p>Something went wrong. Please try again in PersonalFLOW.</p>
              </body>
            </html>
          `);
        });
    } catch (error) {
      logger.error('Error handling loopback callback', {
        error: (error as Error).message,
      });
      res.writeHead(500, { 'Content-Type': 'text/html' });
      res.end('<html><body><h1>Internal Server Error</h1></body></html>');
    }
  }

  /**
   * Clear the LinkedIn import handler slot without draining pending imports.
   * Called by LinkedInPlugin.onUnload() to avoid the no-op pattern that would
   * silently discard any queued imports.
   */
  clearLinkedinImportHandler(): void {
    this.linkedinImportHandler = null;
    logger.info('LinkedIn import handler cleared');
  }

  /**
   * Register a handler for LinkedIn contact imports via deep link
   */
  registerLinkedinImportHandler(
    handler: (contactData: Record<string, any>) => Promise<void>
  ): void {
    this.linkedinImportHandler = handler;
    logger.info('LinkedIn import handler registered');

    // Process any pending imports that arrived before the handler was ready
    if (this.pendingLinkedinImports.length > 0) {
      logger.info(
        `Processing ${this.pendingLinkedinImports.length} pending LinkedIn imports`
      );
      const pending = [...this.pendingLinkedinImports];
      this.pendingLinkedinImports = [];
      for (const data of pending) {
        handler(data).catch((err) => {
          logger.error('Failed to process pending LinkedIn import', {
            error: (err as Error).message,
          });
        });
      }
    }
  }

  /**
   * Handle LinkedIn contact import from deep link.
   * Shows a confirmation dialog to prevent unsolicited imports via crafted URLs.
   */
  private async handleLinkedinImport(
    contactData: Record<string, any>
  ): Promise<void> {
    try {
      const name =
        [contactData.first_name, contactData.last_name]
          .filter(Boolean)
          .join(' ') || 'Unknown contact';

      const { response } = await dialog.showMessageBox({
        type: 'question',
        buttons: ['Import', 'Cancel'],
        defaultId: 0,
        cancelId: 1,
        title: 'Import LinkedIn Contact',
        message: `Import "${name}" into PersonalFLOW?`,
        detail:
          'This contact was received via a deep link. Only confirm if you initiated this import from LinkedIn.',
      });

      if (response !== 0) {
        logger.info('LinkedIn deep-link import cancelled by user', { name });
        return;
      }

      if (this.linkedinImportHandler) {
        await this.linkedinImportHandler(contactData);
      } else {
        logger.warn('LinkedIn import handler not registered, queueing contact');
        this.pendingLinkedinImports.push(contactData);
      }
    } catch (error) {
      logger.error('Failed to handle LinkedIn import', {
        error: (error as Error).message,
      });
    }
  }

  /**
   * Cleanup all resources
   */
  cleanup(): void {
    this.stopLoopbackServer();
    this.callbackHandlers.clear();
    this.linkedinImportHandler = null;
    this.pendingLinkedinImports = [];
  }
}
