// SPDX-License-Identifier: EUPL-1.2
// LinkedInEnhancementService.ts
/// <reference types="../types/window" />
import { Contact } from '../../../types/database';
import { logger } from '../utils/logger';

interface LinkedInCredentials {
  email: string;
  password: string;
}

export interface LinkedInEnhancementResult {
  linkedinUrl?: string;
  company?: string;
  position?: string;
  headline?: string;
  location?: string;
  industry?: string;
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
}

/**
 * Service for handling LinkedIn-based contact enhancement
 */
export class LinkedInEnhancementService {
  /**
   * Check if LinkedIn credentials are set
   */
  static async areCredentialsSet(): Promise<boolean> {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const status = await window.kg.invoke('linkedin:getCredentialStatus');
      return status.hasCredentials;
    } catch (error) {
      logger.error('Error checking LinkedIn credentials:', { error });
      return false;
    }
  }

  /**
   * Save LinkedIn credentials
   */
  static async saveCredentials(
    credentials: LinkedInCredentials
  ): Promise<boolean> {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke(
        'linkedin:saveCredentials',
        credentials
      );
      return result.success;
    } catch (error) {
      logger.error('Error saving LinkedIn credentials:', { error });
      throw error;
    }
  }

  /**
   * Enhance a contact using LinkedIn
   */
  // eslint-disable-next-line complexity, sonarjs/cognitive-complexity
  static async enhanceContact(
    contact: Contact
  ): Promise<LinkedInEnhancementResult> {
    try {
      // First check if we need to initialize the LinkedIn service
      await this.initializeLinkedInService();

      // Determine the search query to use
      let query = '';

      // If we have a LinkedIn URL, use that
      if (contact.linkedin) {
        query = contact.linkedin;
      }
      // Otherwise, build a search query from name and company
      else {
        query =
          `${contact.first_name || ''} ${contact.last_name || ''} ${contact.company || ''}`.trim();

        // If we have an email, use the domain to help with the search
        if (contact.email && contact.email.includes('@')) {
          const domain = contact.email.split('@')[1];
          if (
            domain &&
            !domain.includes('gmail.com') &&
            !domain.includes('yahoo.com') &&
            !domain.includes('hotmail.com')
          ) {
            if (!query.includes(domain.split('.')[0])) {
              query += ` ${domain.split('.')[0]}`;
            }
          }
        }
      }

      if (!query) {
        throw new Error('Not enough information to search on LinkedIn');
      }

      // Call the LinkedIn scraper service using the invoke method
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke('linkedin:scrapeProfile', query);

      if (!result) {
        throw new Error('Failed to scrape LinkedIn profile');
      }

      // Transform the result into our enhancement format
      return {
        linkedinUrl: result.profileUrl,
        company: result.company?.name || null,
        position: result.headline || null,
        headline: result.headline || null,
        location: result.location?.name || null,
        industry: result.industry || null,
        email: result.email || null,
        phone: result.phone || null,
        firstName: result.firstName,
        lastName: result.lastName,
      };
    } catch (error) {
      logger.error('Error enhancing contact with LinkedIn:', { error });
      throw error;
    }
  }

  /**
   * Initialize the LinkedIn service if needed
   */
  private static async initializeLinkedInService(): Promise<void> {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const status = await window.kg.invoke('linkedin:getCredentialStatus');

      if (!status.hasCredentials) {
        throw new Error('LinkedIn credentials are not set');
      }

      if (!status.isLoggedIn) {
        // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
        const loginResult = await window.kg.invoke('linkedin:testLogin');
        if (!loginResult.success) {
          throw new Error(
            `Failed to log in to LinkedIn: ${loginResult.message}`
          );
        }
      }
    } catch (error) {
      logger.error('Error initializing LinkedIn service:', { error });
      throw error;
    }
  }
}
