import * as crypto from 'crypto';
import * as url from 'url';
import { logger } from '../../../utils/logger';

/**
 * OAuth Security Validator - Handles OAuth security validations
 * Focuses on CSRF protection and callback validation
 */
export class OAuthSecurityValidator {
  private pendingOAuthState: string | null = null;

  // Strict whitelist of allowed redirect URIs for security
  private readonly allowedRedirectUris = [
    'http://localhost:8080/auth/google/callback',
    'http://127.0.0.1:8080/auth/google/callback',
    'https://localhost:8080/auth/google/callback',
    'https://127.0.0.1:8080/auth/google/callback',
  ];

  /**
   * Generate cryptographically secure state parameter for CSRF protection
   */
  generateOAuthState(): string {
    this.pendingOAuthState = crypto.randomBytes(32).toString('hex');
    return this.pendingOAuthState;
  }

  /**
   * Validate OAuth state parameter to prevent CSRF attacks
   */
  validateOAuthState(receivedState: string): boolean {
    if (!this.pendingOAuthState || !receivedState) {
      logger.error('OAuth state validation failed', {
        hasPendingState: !!this.pendingOAuthState,
        hasReceivedState: !!receivedState,
      });
      return false;
    }

    // Check lengths first to prevent timing attacks and ensure timingSafeEqual works
    if (this.pendingOAuthState.length !== receivedState.length) {
      logger.error('OAuth state parameter mismatch', {
        stateValidation: 'failed',
        hasExpectedState: !!this.pendingOAuthState,
        hasReceivedState: !!receivedState,
      });
      // Clear the state after failed validation (one-time use)
      this.pendingOAuthState = null;
      return false;
    }

    const isValid = crypto.timingSafeEqual(
      Buffer.from(this.pendingOAuthState),
      Buffer.from(receivedState)
    );

    if (!isValid) {
      logger.error('OAuth state parameter mismatch', {
        stateValidation: 'failed',
        hasExpectedState: !!this.pendingOAuthState,
        hasReceivedState: !!receivedState,
      });
    }

    // Clear the state after validation (one-time use)
    this.pendingOAuthState = null;
    return isValid;
  }

  /**
   * Validate redirect URI against whitelist
   */
  validateRedirectUri(redirectUri: string): boolean {
    return this.allowedRedirectUris.includes(redirectUri);
  }

  /**
   * Get allowed redirect URIs
   */
  getAllowedRedirectUris(): string[] {
    return [...this.allowedRedirectUris];
  }

  /**
   * Comprehensive OAuth callback request validation
   */
  // eslint-disable-next-line complexity
  validateCallbackRequest(
    requestUrl: string,
    parsedUrl: url.UrlWithParsedQuery
  ): string | null {
    // 1. Validate URL structure
    if (!requestUrl || !parsedUrl) {
      return 'Invalid request URL structure';
    }

    // 2. Validate pathname matches expected callback endpoint
    if (parsedUrl.pathname !== '/auth/google/callback') {
      return `Invalid callback path: ${parsedUrl.pathname}`;
    }

    // 3. Validate host/origin (for localhost callbacks)
    const host = parsedUrl.host || 'localhost:8080';
    const allowedHosts = ['localhost:8080', '127.0.0.1:8080'];

    if (!allowedHosts.some((allowedHost) => host === allowedHost)) {
      return `Invalid callback host: ${host}`;
    }

    // 4. Validate protocol (should be http for localhost development)
    const protocol = parsedUrl.protocol || 'http:';
    const allowedProtocols = ['http:', 'https:'];

    if (!allowedProtocols.includes(protocol)) {
      return `Invalid protocol: ${protocol}`;
    }

    // 5. Validate query parameters exist
    if (!parsedUrl.query || typeof parsedUrl.query !== 'object') {
      return 'Missing query parameters';
    }

    // 6. Check for suspicious query parameters (basic security check)
    const query = parsedUrl.query;
    const suspiciousPatterns = [
      /<script/i,
      /javascript:/i,
      /<iframe/i,
      /on\w+=/i, // event handlers like onclick=
      /data:text\/html/i,
    ];

    for (const [key, value] of Object.entries(query)) {
      const stringValue = Array.isArray(value)
        ? value.join('')
        : String(value || '');

      // Check for XSS patterns
      if (suspiciousPatterns.some((pattern) => pattern.test(stringValue))) {
        return `Suspicious content detected in parameter: ${key}`;
      }

      // Check parameter length (prevent DoS)
      if (stringValue.length > 10000) {
        return `Parameter too long: ${key}`;
      }
    }

    // 7. Validate expected parameters are present
    const { code, error } = query;

    if (!code && !error) {
      return 'Missing required OAuth parameters (code or error)';
    }

    if (code && error) {
      return 'Invalid OAuth response: both code and error present';
    }

    // All validations passed
    return null;
  }

  /**
   * Clean up pending OAuth state (call if OAuth flow is cancelled)
   */
  clearPendingOAuthState(): void {
    if (this.pendingOAuthState) {
      logger.info('Clearing pending OAuth state');
      this.pendingOAuthState = null;
    }
  }

  /**
   * Check if there's a pending OAuth state
   */
  hasPendingOAuthState(): boolean {
    return !!this.pendingOAuthState;
  }
}
