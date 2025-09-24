/**
 * OAuth PKCE (Proof Key for Code Exchange) Manager
 * Implements PKCE as specified in RFC 7636 for enhanced OAuth 2.0 security
 */

import * as crypto from 'crypto';
import { logger } from '../../../utils/logger';

export interface PKCEChallenge {
  verifier: string;
  challenge: string;
  method: 'S256';
}

/**
 * Manages PKCE implementation for OAuth 2.0 flows
 * Provides code verifier/challenge generation and validation
 */
export class OAuthPKCEManager {
  private pendingVerifiers: Map<string, { verifier: string; timestamp: number }> = new Map();
  private readonly VERIFIER_EXPIRY_MS = 600000; // 10 minutes

  /**
   * Generate a PKCE challenge for OAuth flow
   * @returns PKCEChallenge containing verifier and challenge
   */
  generatePKCEChallenge(): PKCEChallenge {
    // Generate code verifier (43-128 characters, URL-safe)
    const verifier = this.generateCodeVerifier();

    // Generate code challenge using SHA256
    const challenge = this.generateCodeChallenge(verifier);

    // Store verifier temporarily (will be needed for token exchange)
    const stateKey = crypto.randomBytes(16).toString('hex');
    this.storePendingVerifier(stateKey, verifier);

    logger.info('PKCE challenge generated', {
      method: 'S256',
      verifierLength: verifier.length,
      stateKey
    });

    return {
      verifier,
      challenge,
      method: 'S256'
    };
  }

  /**
   * Generate a cryptographically secure code verifier
   * @returns URL-safe code verifier string (128 characters)
   */
  private generateCodeVerifier(): string {
    // RFC 7636 recommends 43-128 characters
    // We'll use 128 for maximum security
    const buffer = crypto.randomBytes(96);

    // Convert to URL-safe base64
    return buffer
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');
  }

  /**
   * Generate code challenge from verifier using SHA256
   * @param verifier - The code verifier
   * @returns Base64url-encoded SHA256 hash of verifier
   */
  private generateCodeChallenge(verifier: string): string {
    const hash = crypto.createHash('sha256');
    hash.update(verifier);

    // Convert to base64url encoding
    return hash
      .digest('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');
  }

  /**
   * Store a pending verifier for later retrieval during token exchange
   * @param stateKey - Unique key to identify this OAuth flow
   * @param verifier - The code verifier to store
   */
  storePendingVerifier(stateKey: string, verifier: string): void {
    // Clean expired verifiers first
    this.cleanExpiredVerifiers();

    this.pendingVerifiers.set(stateKey, {
      verifier,
      timestamp: Date.now()
    });

    logger.info('PKCE verifier stored', {
      stateKey,
      totalPending: this.pendingVerifiers.size
    });
  }

  /**
   * Retrieve and remove a pending verifier for token exchange
   * @param stateKey - The state key to retrieve verifier for
   * @returns The code verifier or null if not found/expired
   */
  retrieveVerifier(stateKey: string): string | null {
    const entry = this.pendingVerifiers.get(stateKey);

    if (!entry) {
      logger.warn('PKCE verifier not found', { stateKey });
      return null;
    }

    // Check if expired
    if (Date.now() - entry.timestamp > this.VERIFIER_EXPIRY_MS) {
      logger.warn('PKCE verifier expired', {
        stateKey,
        ageMs: Date.now() - entry.timestamp
      });
      this.pendingVerifiers.delete(stateKey);
      return null;
    }

    // Remove and return verifier (one-time use)
    this.pendingVerifiers.delete(stateKey);

    logger.info('PKCE verifier retrieved', { stateKey });
    return entry.verifier;
  }

  /**
   * Clean up expired verifiers
   */
  private cleanExpiredVerifiers(): void {
    const now = Date.now();
    let cleaned = 0;

    for (const [key, entry] of this.pendingVerifiers.entries()) {
      if (now - entry.timestamp > this.VERIFIER_EXPIRY_MS) {
        this.pendingVerifiers.delete(key);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      logger.info('Cleaned expired PKCE verifiers', {
        cleaned,
        remaining: this.pendingVerifiers.size
      });
    }
  }

  /**
   * Verify a code challenge matches a verifier
   * Used for testing and validation
   * @param verifier - The original code verifier
   * @param challenge - The challenge to verify
   * @returns True if challenge matches verifier
   */
  verifyChallenge(verifier: string, challenge: string): boolean {
    const expectedChallenge = this.generateCodeChallenge(verifier);

    // Use timing-safe comparison to prevent timing attacks
    if (challenge.length !== expectedChallenge.length) {
      return false;
    }

    return crypto.timingSafeEqual(
      Buffer.from(challenge),
      Buffer.from(expectedChallenge)
    );
  }

  /**
   * Clear all pending verifiers
   * Call this on service shutdown
   */
  clearAllVerifiers(): void {
    const count = this.pendingVerifiers.size;
    this.pendingVerifiers.clear();

    if (count > 0) {
      logger.info('Cleared all PKCE verifiers', { count });
    }
  }

  /**
   * Get PKCE parameters for OAuth authorization URL
   * @param challenge - The PKCE challenge object
   * @returns URL parameters to add to authorization request
   */
  getAuthorizationParams(challenge: PKCEChallenge): Record<string, string> {
    return {
      code_challenge: challenge.challenge,
      code_challenge_method: challenge.method
    };
  }

  /**
   * Get PKCE parameters for token exchange
   * @param stateKey - The state key to retrieve verifier
   * @returns URL parameters to add to token request, or null if verifier not found
   */
  getTokenExchangeParams(stateKey: string): Record<string, string> | null {
    const verifier = this.retrieveVerifier(stateKey);

    if (!verifier) {
      return null;
    }

    return {
      code_verifier: verifier
    };
  }
}

// Export singleton instance for shared use
export const pkceManager = new OAuthPKCEManager();