// LinkedInEnhancementService.ts
import { Contact } from '../../../types/database';

interface LinkedInCredentials {
  email: string;
  password: string;
}

interface LinkedInEnhancementResult {
  linkedinUrl?: string;
  company?: string | null;
  position?: string | null;
  headline?: string | null;
  location?: string | null;
  industry?: string | null;
  email?: string | null;
  phone?: string | null;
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
      const result = await window.api['linkedin:getCredentialStatus']();
      return result.hasCredentials;
    } catch (error) {
      console.error('Error checking LinkedIn credentials:', error);
      return false;
    }
  }
  
  /**
   * Save LinkedIn credentials
   */
  static async saveCredentials(credentials: LinkedInCredentials): Promise<boolean> {
    try {
      const result = await window.api['linkedin:saveCredentials'](credentials);
      return result.success;
    } catch (error) {
      console.error('Error saving LinkedIn credentials:', error);
      throw error;
    }
  }
  
  /**
   * Enhance a contact using LinkedIn
   */
  static async enhanceContact(contact: Contact): Promise<LinkedInEnhancementResult> {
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
        query = `${contact.first_name || ''} ${contact.last_name || ''} ${contact.company || ''}`.trim();
        
        // If we have an email, use the domain to help with the search
        if (contact.email && contact.email.includes('@')) {
          const domain = contact.email.split('@')[1];
          if (domain && !domain.includes('gmail.com') && !domain.includes('yahoo.com') && !domain.includes('hotmail.com')) {
            if (!query.includes(domain.split('.')[0])) {
              query += ` ${domain.split('.')[0]}`;
            }
          }
        }
      }
      
      if (!query) {
        throw new Error('Not enough information to search on LinkedIn');
      }
      
      // Call the LinkedIn scraper service
      const result = await window.api['linkedin:scrapeProfile'](query);
      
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
        lastName: result.lastName
      };
    } catch (error) {
      console.error('Error enhancing contact with LinkedIn:', error);
      throw error;
    }
  }
  
  /**
   * Initialize the LinkedIn service if needed
   */
  private static async initializeLinkedInService(): Promise<void> {
    try {
      const status = await window.api['linkedin:getCredentialStatus']();
      
      if (!status.hasCredentials) {
        throw new Error('LinkedIn credentials are not set');
      }
      
      if (!status.isLoggedIn) {
        const loginResult = await window.api['linkedin:testLogin']();
        if (!loginResult.success) {
          throw new Error(`Failed to log in to LinkedIn: ${loginResult.message}`);
        }
      }
    } catch (error) {
      console.error('Error initializing LinkedIn service:', error);
      throw error;
    }
  }
}
