/**
 * LinkedIn Credential Manager
 *
 * Manages secure storage and retrieval of LinkedIn OAuth tokens and session data,
 * extending the base OAuth credential manager for secure storage.
 */

import { logger } from '../../../utils/logger';
import { OAuthCredentialBase, StoredOAuthCredentials } from '../../oauth/shared/OAuthCredentialBase';

export interface LinkedInStoredCredentials extends StoredOAuthCredentials {
  session_cookies?: string; // For authenticated session support
}

export interface LinkedInConnectionStatus {
  isConnected: boolean;
  userEmail?: string;
  userName?: string;
  lastConnected?: Date;
  tokenExpiry?: Date;
}

/**
 * Manages LinkedIn credentials with secure storage
 * Extends OAuthCredentialBase to use SecureStorage with biometric support
 */
export class LinkedInCredentialManager extends OAuthCredentialBase {
  constructor() {
    super('LinkedIn', 'PersonalFlow-LinkedIn');
    logger.info('LinkedIn credential manager initialized with secure storage');
  }

  /**
   * Store LinkedIn-specific credentials including session cookies
   */
  async storeLinkedInCredentials(
    tokens: LinkedInStoredCredentials,
    userEmail?: string,
    userName?: string
  ): Promise<void> {
    try {
      // Use the base class method which already uses SecureStorage
      await this.storeCredentials(tokens, userEmail, userName);

      logger.info('LinkedIn credentials stored securely', {
        hasSessionCookies: !!tokens.session_cookies,
        userEmail: userEmail || this.userEmail
      });
    } catch (error) {
      logger.error('Failed to store LinkedIn credentials', {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Get LinkedIn session cookies if available
   */
  getSessionCookies(): string | null {
    const credentials = this.credentials as LinkedInStoredCredentials;
    return credentials?.session_cookies || null;
  }

  /**
   * Update session cookies
   */
  async updateSessionCookies(cookies: string): Promise<void> {
    if (this.credentials) {
      const linkedInCreds = this.credentials as LinkedInStoredCredentials;
      linkedInCreds.session_cookies = cookies;
      linkedInCreds.lastUpdated = Date.now();

      await this.storeCredentials(linkedInCreds);
      logger.info('LinkedIn session cookies updated');
    } else {
      logger.warn('No credentials to update session cookies');
    }
  }

  /**
   * Get LinkedIn connection status
   */
  async getLinkedInConnectionStatus(): Promise<LinkedInConnectionStatus> {
    const status = this.getConnectionStatus();

    return {
      isConnected: status.isConnected,
      userEmail: status.userEmail,
      userName: status.userName,
      lastConnected: status.lastUpdated,
      tokenExpiry: status.tokenExpiry
    };
  }

  /**
   * Check if LinkedIn session is valid
   */
  isSessionValid(): boolean {
    // Check both token validity and session cookies presence
    const hasValidToken = !this.isTokenExpired();
    const hasSessionCookies = !!this.getSessionCookies();

    return hasValidToken || hasSessionCookies;
  }

  /**
   * Clear LinkedIn credentials including session data
   */
  async clearLinkedInCredentials(): Promise<void> {
    try {
      await this.clearCredentials();
      logger.info('LinkedIn credentials and session data cleared');
    } catch (error) {
      logger.error('Failed to clear LinkedIn credentials', {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }
}