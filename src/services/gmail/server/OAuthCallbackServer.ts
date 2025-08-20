import * as http from 'http';
import * as url from 'url';
import { logger } from '../../../utils/logger';
import { OAuthSecurityValidator } from '../security/OAuthSecurityValidator';

/**
 * OAuth Callback Server - Handles HTTP server for OAuth callbacks
 * Focuses on server management and callback processing
 */
export class OAuthCallbackServer {
  private server: http.Server | null = null;
  private securityValidator: OAuthSecurityValidator;

  constructor(securityValidator: OAuthSecurityValidator) {
    this.securityValidator = securityValidator;
  }

  /**
   * Start callback server to handle OAuth redirect
   */
  async start(onCallback: (code: string) => Promise<void>): Promise<void> {
    if (this.server) {
      return; // Server already running
    }

    return new Promise((resolve, reject) => {
      this.server = http.createServer(async (req, res) => {
        await this.handleRequest(req, res, onCallback);
      });

      this.server.on('error', (error) => {
        logger.error('OAuth callback server error', { error });
        reject(error);
      });

      this.server.listen(8080, '127.0.0.1', () => {
        logger.info('OAuth callback server started on http://localhost:8080');
        resolve();
      });
    });
  }

  /**
   * Handle incoming HTTP request
   */
  private async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    onCallback: (code: string) => Promise<void>
  ): Promise<void> {
    if (!req.url) {
      this.sendErrorResponse(res, 400, 'Invalid request', 'Invalid request');
      return;
    }

    const parsedUrl = url.parse(req.url, true);

    if (parsedUrl.pathname === '/auth/google/callback') {
      await this.handleOAuthCallback(req.url, parsedUrl, res, onCallback);
    } else {
      this.sendErrorResponse(res, 404, 'Not Found', 'Not Found');
    }
  }

  /**
   * Handle OAuth callback specifically
   */
  private async handleOAuthCallback(
    requestUrl: string,
    parsedUrl: url.UrlWithParsedQuery,
    res: http.ServerResponse,
    onCallback: (code: string) => Promise<void>
  ): Promise<void> {
    const { code, error, state } = parsedUrl.query;

    // Validate callback parameters
    const validationError = this.securityValidator.validateCallbackRequest(
      requestUrl,
      parsedUrl
    );
    if (validationError) {
      logger.error('OAuth callback validation failed', {
        error: validationError,
      });
      this.sendErrorResponse(
        res,
        400,
        'Invalid OAuth Callback',
        validationError
      );
      this.stop();
      return;
    }

    // Handle OAuth error response
    if (error) {
      logger.error('OAuth error received', { error });
      this.sendErrorResponse(
        res,
        400,
        'Authorization Failed',
        `Error: ${error}`
      );
      this.stop();
      return;
    }

    // Validate state parameter for CSRF protection
    if (
      !state ||
      typeof state !== 'string' ||
      !this.securityValidator.validateOAuthState(state)
    ) {
      logger.error('OAuth state validation failed', {
        hasState: !!state,
        stateType: typeof state,
      });
      this.sendErrorResponse(
        res,
        400,
        'Security Validation Failed',
        'Invalid or missing security parameters. This may indicate a potential security issue.'
      );
      this.stop();
      return;
    }

    // Process authorization code
    if (code && typeof code === 'string') {
      try {
        // Handle the OAuth callback
        await onCallback(code);

        this.sendSuccessResponse(res);

        logger.info('OAuth flow completed successfully via callback server');

        // Stop the server after successful authentication
        setTimeout(() => {
          this.stop();
        }, 1000);
      } catch (error) {
        logger.error('Failed to process OAuth callback', { error });
        this.sendErrorResponse(
          res,
          500,
          'Authentication Error',
          'Failed to complete Gmail connection. Please try again.'
        );
        this.stop();
      }
    } else {
      this.sendErrorResponse(
        res,
        400,
        'Invalid Authorization Code',
        'No authorization code received. Please try again.'
      );
      this.stop();
    }
  }

  /**
   * Send success response to browser
   */
  private sendSuccessResponse(res: http.ServerResponse): void {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`
      <html>
        <head>
          <title>Gmail Connected Successfully</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; text-align: center; padding: 50px; }
            .success { color: #4CAF50; }
          </style>
        </head>
        <body>
          <h1 class="success">Gmail Connected Successfully!</h1>
          <p>You can close this window and return to PersonalFlow.</p>
          <script>
            setTimeout(() => {
              window.close();
            }, 2000);
          </script>
        </body>
      </html>
    `);
  }

  /**
   * Send error response to browser
   */
  private sendErrorResponse(
    res: http.ServerResponse,
    statusCode: number,
    title: string,
    message: string
  ): void {
    res.writeHead(statusCode, { 'Content-Type': 'text/html' });
    res.end(`
      <html>
        <head>
          <title>${title}</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; text-align: center; padding: 50px; }
            .error { color: #f44336; }
          </style>
        </head>
        <body>
          <h1 class="error">${title}</h1>
          <p>${message}</p>
          <p>You can close this window and try again.</p>
        </body>
      </html>
    `);
  }

  /**
   * Stop the callback server
   */
  stop(): void {
    if (this.server) {
      this.server.close(() => {
        logger.info('OAuth callback server stopped');
      });
      this.server = null;
    }
  }

  /**
   * Check if server is running
   */
  isRunning(): boolean {
    return !!this.server;
  }
}
