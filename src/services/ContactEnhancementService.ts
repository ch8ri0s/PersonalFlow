// ContactEnhancementService.ts
import { logger } from '../utils/logger';
import { Contact, EnhancementResult, Relationship, ContactEnrichmentLog } from '../types/database';
import { AIService, LinkedInService, ContactService, ServiceResult, DatabaseService } from '../types/services';
import { v4 as uuidv4 } from 'uuid';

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
  private databaseService?: DatabaseService;

  constructor(
    aiService: AIService,
    linkedInService: LinkedInService,
    contactService: ContactService,
    databaseService?: DatabaseService
  ) {
    this.aiService = aiService;
    this.linkedInService = linkedInService;
    this.contactService = contactService;
    this.databaseService = databaseService;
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
      
      // Log enrichment start
      await this.logEnrichmentStep(contactId, 'enrichment_started', 'start', '', 'Enhancement process initiated', 1.0, 'system', 'enhancement-service');

      // Get AI-based enhancements
      logger.info(`Initiating AI-based enhancement for contact: ${contactId}`);
      await this.logEnrichmentStep(contactId, 'ai_analysis', 'start', '', 'Starting AI analysis', 1.0, 'ai-analysis', 'mistral-7b');
      
      const aiEnhancements = await this.aiService.enhanceContact(contact);

      // Log AI enhancement completion
      await this.logEnrichmentStep(contactId, 'ai_analysis', 'complete', '', `Found ${aiEnhancements.changes.length} suggestions`, 0.9, 'ai-analysis', 'mistral-7b');

      // Try LinkedIn enrichment if URL is available
      let linkedInResult: ServiceResult<{
        data: Partial<Contact>;
        changes: EnhancementResult[];
      }> | null = null;

      if (contact.linkedin) {
        try {
          logger.info(`Starting LinkedIn enrichment for contact: ${contactId}`);
          await this.logEnrichmentStep(contactId, 'linkedin_enrichment', 'start', '', 'Starting LinkedIn profile analysis', 1.0, 'linkedin', 'linkedin-scraper');
          
          linkedInResult = await this.linkedInService.enrichContact(
            contactId,
            contact.linkedin
          );
          
          if (linkedInResult?.success) {
            await this.logEnrichmentStep(contactId, 'linkedin_enrichment', 'complete', '', `LinkedIn enrichment successful`, 0.95, 'linkedin', 'linkedin-scraper');
          }
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : String(error);
          logger.warn('LinkedIn enrichment failed, continuing with AI only:', { error: errorMessage });
          await this.logEnrichmentStep(contactId, 'linkedin_enrichment', 'error', '', errorMessage, 0.0, 'linkedin', 'linkedin-scraper');
        }
      } else {
        logger.info(`No LinkedIn URL available for contact: ${contactId}`);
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

      // Log enrichment changes
      const allChanges = [
        ...aiEnhancements.changes,
        ...(linkedInResult?.success && linkedInResult.data ? linkedInResult.data.changes : [])
      ];

      // Log AI-based changes
      if (aiEnhancements.changes.length > 0) {
        await this.logEnrichmentChanges(
          contactId,
          aiEnhancements.changes,
          'ai-analysis',
          'mistral-7b' // This should come from AI service config
        );
      }

      // Log LinkedIn-based changes
      if (linkedInResult?.success && linkedInResult.data && linkedInResult.data.changes.length > 0) {
        await this.logEnrichmentChanges(
          contactId,
          linkedInResult.data.changes,
          'linkedin',
          'linkedin-scraper'
        );
      }

      // Log enrichment completion
      await this.logEnrichmentStep(
        contactId, 
        'enrichment_completed', 
        'complete', 
        '', 
        `Enhancement completed with ${allChanges.length} changes`, 
        1.0, 
        'system', 
        'enhancement-service'
      );

      // Return combined results
      return {
        success: true,
        data: {
          contact: updatedContact,
          changes: allChanges,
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

  /**
   * Log enrichment changes to the database
   */
  private async logEnrichmentChanges(
    contactId: string,
    changes: EnhancementResult[],
    source: string,
    agent: string
  ): Promise<void> {
    if (!this.databaseService) {
      logger.warn('DatabaseService not available for logging enrichment history');
      return;
    }

    try {
      for (const change of changes) {
        const logEntry: ContactEnrichmentLog = {
          id: uuidv4(),
          contact_id: contactId,
          enrichment_type: this.getEnrichmentType(change.field),
          field_updated: change.field,
          previous_value: change.oldValue,
          new_value: change.newValue,
          confidence_score: change.confidence,
          source: source,
          enrichment_agent: agent,
          created_at: new Date().toISOString()
        };

        await this.databaseService.dbRun(
          `INSERT INTO contact_enrichment_log 
           (id, contact_id, enrichment_type, field_updated, previous_value, new_value, 
            confidence_score, source, enrichment_agent, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            logEntry.id,
            logEntry.contact_id,
            logEntry.enrichment_type,
            logEntry.field_updated,
            logEntry.previous_value,
            logEntry.new_value,
            logEntry.confidence_score,
            logEntry.source,
            logEntry.enrichment_agent,
            logEntry.created_at
          ]
        );
      }
      
      logger.info(`Logged ${changes.length} enrichment changes for contact ${contactId}`);
    } catch (error) {
      logger.error('Failed to log enrichment changes:', { error });
      // Don't throw - logging failure shouldn't stop the enrichment process
    }
  }

  /**
   * Get enrichment type based on field name
   */
  private getEnrichmentType(field: string): string {
    const fieldTypeMap: Record<string, string> = {
      'job_title': 'title',
      'company': 'company',
      'linkedin': 'social',
      'twitter': 'social',
      'website': 'social',
      'email': 'contact',
      'phone': 'contact',
      'address': 'location',
      'location': 'location'
    };
    
    return fieldTypeMap[field] || 'other';
  }

  /**
   * Log a single enrichment step (for tracking progress)
   */
  private async logEnrichmentStep(
    contactId: string,
    enrichmentType: string,
    field: string,
    previousValue: string,
    newValue: string,
    confidence: number,
    source: string,
    agent: string
  ): Promise<void> {
    if (!this.databaseService) {
      logger.warn('Cannot log enrichment step - DatabaseService not available');
      return;
    }

    try {
      await this.databaseService.dbRun(
        `INSERT INTO contact_enrichment_log 
         (id, contact_id, enrichment_type, field_updated, previous_value, new_value, 
          confidence_score, source, enrichment_agent, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          uuidv4(),
          contactId,
          enrichmentType,
          field,
          previousValue,
          newValue,
          confidence,
          source,
          agent,
          new Date().toISOString()
        ]
      );
    } catch (error) {
      logger.error('Failed to log enrichment step:', { error });
    }
  }

  /**
   * Get enrichment history for a contact
   */
  async getEnhancementHistory(
    contactId: string,
    minConfidence?: number
  ): Promise<ServiceResult<ContactEnrichmentLog[]>> {
    if (!this.databaseService) {
      return {
        success: false,
        message: 'DatabaseService not available'
      };
    }

    try {
      let query = `
        SELECT * FROM contact_enrichment_log 
        WHERE contact_id = ?
      `;
      const params: any[] = [contactId];

      if (minConfidence !== undefined) {
        query += ' AND confidence_score >= ?';
        params.push(minConfidence);
      }

      query += ' ORDER BY created_at DESC';

      const logs = await this.databaseService.dbAll(query, params);
      
      return {
        success: true,
        data: logs
      };
    } catch (error) {
      logger.error('Failed to get enrichment history:', { error });
      return {
        success: false,
        message: 'Failed to retrieve enrichment history'
      };
    }
  }
} 