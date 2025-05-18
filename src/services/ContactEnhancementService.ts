// ContactEnhancementService.ts
import { logger } from '../utils/logger';
import { Contact, EnhancementResult, Relationship } from '../types/database';
import { AIService, LinkedInService, ContactService, ServiceResult } from '../types/services';

export interface EnhancementResponse {
  contact: Contact;
  changes: EnhancementResult[];
  relationships: Relationship[];
  rawOutput: string;
}

export class ContactEnhancementService {
  private aiService: AIService;
  private linkedInService: LinkedInService;
  private contactService: ContactService;

  constructor(
    aiService: AIService,
    linkedInService: LinkedInService,
    contactService: ContactService
  ) {
    this.aiService = aiService;
    this.linkedInService = linkedInService;
    this.contactService = contactService;
  }

  /**
   * Enhance a contact using both AI and LinkedIn data
   * @param contactId The ID of the contact to enhance
   * @returns Enhanced contact data and suggested changes
   */
  async enhanceContact(contactId: string): Promise<ServiceResult<EnhancementResponse>> {
    try {
      // Get the contact
      const contact = await this.contactService.getById(contactId);
      if (!contact) {
        return {
          success: false,
          message: 'Contact not found'
        };
      }

      logger.info(`Starting enhancement for contact: ${contactId}`);

      // Get AI-based enhancements
      const aiEnhancements = await this.aiService.enhanceContact(contact);

      // Try LinkedIn enrichment if URL is available
      let linkedInResult: ServiceResult<{
        data: Partial<Contact>;
        changes: EnhancementResult[];
      }> | null = null;

      if (contact.linkedin) {
        try {
          linkedInResult = await this.linkedInService.enrichContact(
            contactId,
            contact.linkedin
          );
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : String(error);
          logger.warn('LinkedIn enrichment failed, continuing with AI only:', { error: errorMessage });
        }
      }

      // Merge enhancements
      const linkedInData = linkedInResult?.success && linkedInResult.data ? linkedInResult.data.data : {};
      const contactUpdate: Partial<Contact> = {
        ...contact,
        ...aiEnhancements.contact,
        ...linkedInData
      };

      // Update the contact with verified changes
      const updateResult = await this.contactService.update(contactId, contactUpdate);
      if (!updateResult.success) {
        return {
          success: false,
          message: 'Failed to update contact with enhancements',
          error: updateResult.message
        };
      }

      // Get the updated contact
      const updatedContact = await this.contactService.getById(contactId);
      if (!updatedContact) {
        return {
          success: false,
          message: 'Failed to retrieve updated contact'
        };
      }

      // Return combined results
      const linkedInChanges = linkedInResult?.success && linkedInResult.data ? linkedInResult.data.changes : [];
      return {
        success: true,
        data: {
          contact: updatedContact,
          changes: [
            ...aiEnhancements.changes,
            ...linkedInChanges
          ],
          relationships: aiEnhancements.relationships,
          rawOutput: aiEnhancements.rawOutput
        }
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error in contact enhancement:', { error: errorMessage });
      return {
        success: false,
        message: 'Enhancement failed',
        error: errorMessage
      };
    }
  }

  /**
   * Initialize the service
   */
  async initialize(): Promise<void> {
    // Verify required services
    if (!this.aiService || !this.linkedInService || !this.contactService) {
      throw new Error('Required services not provided');
    }
    logger.info('Contact enhancement service initialized');
  }

  /**
   * Clean up resources
   */
  async shutdown(): Promise<void> {
    // Nothing to clean up currently
    logger.info('Contact enhancement service shut down');
  }
} 