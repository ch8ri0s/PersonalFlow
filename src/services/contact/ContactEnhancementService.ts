import { logger } from '../../utils/logger';
import { DatabaseService, ServiceResult } from '../../types/services';
import { Contact } from '../../types/database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { withServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';

/**
 * ContactEnhancementService - Handles AI and LinkedIn-based contact enhancement
 */
export class ContactEnhancementService extends DatabaseTransactionMixin {
  constructor(db: DatabaseService) {
    super(db);
  }

  /**
   * Enhance contact with AI and LinkedIn data
   */
  async enhanceContact(
    contact: Contact, 
    options?: { 
      aiService?: any; 
      linkedInService?: any;
      updateContact?: (id: string, data: Partial<Contact>) => Promise<any>;
    }
  ): Promise<ServiceResult<any>> {
    return withServiceErrorHandling(
      async () => {
        logger.info('🚀 Starting contact enhancement process', { contactId: contact.id });

        const enhancementResults: any[] = [];
        const relationships: any[] = [];

        // AI Enhancement (if AI service available)
        if (options?.aiService) {
          try {
            const aiResult = await this.performAIEnhancement(contact, options.aiService);
            if (aiResult.success) {
              enhancementResults.push(...(aiResult.data || []));
            }
          } catch (aiError) {
            logger.warn('⚠️ AI enhancement failed, continuing with other methods', { error: aiError });
          }
        }

        // LinkedIn Enhancement (if LinkedIn service available)
        if (options?.linkedInService) {
          try {
            const linkedInResult = await this.performLinkedInEnhancement(contact, options.linkedInService);
            if (linkedInResult.success) {
              enhancementResults.push(...(linkedInResult.data || []));
            }
          } catch (linkedInError) {
            logger.warn('⚠️ LinkedIn enhancement failed, continuing', { error: linkedInError });
          }
        }

        // Apply enhancements to contact
        if (enhancementResults.length > 0 && options?.updateContact) {
          const updatedFields: any = {};
          
          for (const enhancement of enhancementResults) {
            if (enhancement.field && enhancement.newValue) {
              updatedFields[enhancement.field] = enhancement.newValue;
            }
          }

          if (Object.keys(updatedFields).length > 0) {
            await options.updateContact(contact.id, updatedFields);
          }
        }

        logger.info('✅ Contact enhancement completed', {
          contactId: contact.id,
          enhancementsApplied: enhancementResults.length,
          relationshipsFound: relationships.length
        });

        return {
          contact,
          changes: enhancementResults,
          relationships,
          rawOutput: `Enhanced with ${enhancementResults.length} improvements`
        };
      },
      createErrorContext('enhance contact', 'ContactEnhancementService', { contactId: contact.id })
    );
  }

  /**
   * Perform AI-based contact enhancement
   */
  private async performAIEnhancement(contact: Contact, aiService: any): Promise<ServiceResult<any[]>> {
    try {
      const enhancements: any[] = [];
      
      // Example AI enhancement - in real implementation, this would call the AI service
      if (!contact.job_title && contact.company) {
        // AI could suggest job title based on company and contact context
        const suggestedTitle = await this.suggestJobTitle(contact, aiService);
        if (suggestedTitle) {
          enhancements.push({
            field: 'job_title',
            oldValue: contact.job_title,
            newValue: suggestedTitle,
            source: 'ai',
            confidence: 0.7
          });
        }
      }

      // Enhance notes with AI insights
      if (contact.notes && aiService.generateInsights) {
        try {
          const insights = await aiService.generateInsights(contact.notes);
          if (insights) {
            enhancements.push({
              field: 'ai_insights',
              oldValue: null,
              newValue: insights,
              source: 'ai',
              confidence: 0.8
            });
          }
        } catch (error) {
          logger.debug('AI insights generation failed', { error });
        }
      }

      return {
        success: true,
        data: enhancements
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'AI enhancement failed'
      };
    }
  }

  /**
   * Perform LinkedIn-based contact enhancement
   */
  private async performLinkedInEnhancement(contact: Contact, linkedInService: any): Promise<ServiceResult<any[]>> {
    try {
      const enhancements: any[] = [];
      
      // Search for LinkedIn profile
      if (contact.first_name && contact.last_name && !contact.linkedin_url) {
        try {
          const profile = await linkedInService.searchProfile({
            firstName: contact.first_name,
            lastName: contact.last_name,
            company: contact.company
          });

          if (profile && profile.url) {
            enhancements.push({
              field: 'linkedin_url',
              oldValue: contact.linkedin_url,
              newValue: profile.url,
              source: 'linkedin',
              confidence: 0.9
            });

            // Extract job title if missing
            if (!contact.job_title && profile.jobTitle) {
              enhancements.push({
                field: 'job_title',
                oldValue: contact.job_title,
                newValue: profile.jobTitle,
                source: 'linkedin',
                confidence: 0.95
              });
            }

            // Extract company if missing
            if (!contact.company && profile.company) {
              enhancements.push({
                field: 'company',
                oldValue: contact.company,
                newValue: profile.company,
                source: 'linkedin',
                confidence: 0.95
              });
            }
          }
        } catch (error) {
          logger.debug('LinkedIn profile search failed', { error });
        }
      }

      // Enhance existing LinkedIn profile data
      if (contact.linkedin_url && linkedInService.enrichProfile) {
        try {
          const enrichedData = await linkedInService.enrichProfile(contact.linkedin_url);
          
          if (enrichedData) {
            // Update job title if newer
            if (enrichedData.jobTitle && enrichedData.jobTitle !== contact.job_title) {
              enhancements.push({
                field: 'job_title',
                oldValue: contact.job_title,
                newValue: enrichedData.jobTitle,
                source: 'linkedin',
                confidence: 0.95
              });
            }

            // Add skills as custom field
            if (enrichedData.skills && enrichedData.skills.length > 0) {
              enhancements.push({
                field: 'skills',
                oldValue: null,
                newValue: enrichedData.skills,
                source: 'linkedin',
                confidence: 0.9
              });
            }
          }
        } catch (error) {
          logger.debug('LinkedIn profile enrichment failed', { error });
        }
      }

      return {
        success: true,
        data: enhancements
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'LinkedIn enhancement failed'
      };
    }
  }

  /**
   * Suggest job title based on AI analysis
   */
  private async suggestJobTitle(contact: Contact, aiService: any): Promise<string | null> {
    try {
      if (!aiService.suggestJobTitle) return null;

      const context = {
        company: contact.company,
        notes: contact.notes,
        email: contact.email,
        customFields: contact.custom_fields
      };

      const suggestion = await aiService.suggestJobTitle(context);
      return suggestion || null;
    } catch (error) {
      logger.debug('Job title suggestion failed', { error });
      return null;
    }
  }

  /**
   * Get enhancement history for a contact
   */
  async getEnhancementHistory(contactId: string): Promise<ServiceResult<any[]>> {
    return withServiceErrorHandling(
      async () => {
        // In a real implementation, this would query enhancement logs from the database
        const sql = `
          SELECT 
            id,
            contact_id,
            enhancement_type,
            field_name,
            old_value,
            new_value,
            source,
            confidence,
            created_at
          FROM contact_enhancement_history
          WHERE contact_id = ?
          ORDER BY created_at DESC
          LIMIT 50
        `;

        try {
          const history = await this.db.dbAll(sql, [contactId]);
          return history || [];
        } catch (error) {
          // Table might not exist yet - return empty array
          logger.debug('Enhancement history table not found', { error });
          return [];
        }
      },
      createErrorContext('get enhancement history', 'ContactEnhancementService', { contactId }),
      [] // fallback value
    );
  }

  /**
   * Store enhancement history
   */
  async recordEnhancement(
    contactId: string,
    enhancement: {
      field: string;
      oldValue: any;
      newValue: any;
      source: string;
      confidence: number;
    }
  ): Promise<ServiceResult<boolean>> {
    return withServiceErrorHandling(
      async () => {
        const sql = `
          INSERT INTO contact_enhancement_history (
            id, contact_id, enhancement_type, field_name, 
            old_value, new_value, source, confidence, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        const id = `enh_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        const values = [
          id,
          contactId,
          'field_update',
          enhancement.field,
          JSON.stringify(enhancement.oldValue),
          JSON.stringify(enhancement.newValue),
          enhancement.source,
          enhancement.confidence,
          Date.now()
        ];

        try {
          await this.db.dbRun(sql, values);
          return true;
        } catch (error) {
          // Table might not exist - log but don't fail
          logger.debug('Failed to record enhancement history', { error });
          return false;
        }
      },
      createErrorContext('record enhancement', 'ContactEnhancementService', { contactId }),
      false // fallback value
    );
  }
}