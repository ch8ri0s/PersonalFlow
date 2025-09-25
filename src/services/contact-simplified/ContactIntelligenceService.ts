/**
 * ContactIntelligenceService - AI Enhancement Layer
 *
 * Provides AI-powered contact enhancement, company extraction,
 * and relationship analysis with graceful degradation when AI
 * services are unavailable.
 */

import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { Contact, Company } from '../../types/database';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import {
  withServiceErrorHandling,
  createErrorContext,
} from '../../utils/serviceErrorHandler';
import { BaseService } from '../BaseService';
import { ContactCoreService } from './ContactCoreService';
import type { AIService } from './AIServiceTypes';
import type { CompanyService } from '../company/CompanyService';

export interface EnhancementResult {
  enhanced: boolean;
  fields: {
    jobTitle?: string;
    company?: string;
    industry?: string;
    location?: string;
    seniority?: string;
  };
  insights?: string;
  confidence: number;
}

export interface RelationshipInsight {
  contactId: string;
  contactName: string;
  relationshipType: string;
  strength: number;
  lastInteraction?: string;
  sharedConnections?: number;
}

export interface CompanyExtractionResult {
  company: Company | null;
  confidence: number;
  source: 'email_domain' | 'ai_extraction' | 'manual' | 'existing';
}

/**
 * Service for AI-powered contact intelligence with graceful degradation
 */
export class ContactIntelligenceService extends BaseService {
  private hasAISupport = false;

  constructor(
    private contactCore: ContactCoreService,
    private aiService?: AIService,
    private companyService?: CompanyService
  ) {
    super('ContactIntelligenceService');
    this.hasAISupport = !!aiService;
  }

  protected async initializeService(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      await this.contactCore.initialize();
      this.initialized = true;
      logger.info('ContactIntelligenceService initialized', {
        aiSupport: this.hasAISupport,
        companySupport: !!this.companyService,
      });
    } catch (error) {
      logger.error('ContactIntelligenceService initialization failed', {
        error,
      });
      throw error;
    }
  }

  async initialize(): Promise<void> {
    await this.initializeService();
  }

  protected async ensureInitialized(): Promise<ServiceResult<void>> {
    if (!this.initialized) {
      await this.initializeService();
    }
    return ServiceResultBuilder.success(undefined);
  }

  // ============================================
  // AI Enhancement (With Graceful Degradation)
  // ============================================

  /**
   * Enhance contact with AI-powered insights
   */
  async enhanceContact(
    contactId: string
  ): Promise<ServiceResult<EnhancementResult>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Get contact data
        const contactResult = await this.contactCore.getById(contactId);
        if (!contactResult.success || !contactResult.data) {
          return ServiceResultBuilder.error('Contact not found');
        }

        const contact = contactResult.data;

        // If no AI service, provide basic enhancement
        if (!this.hasAISupport || !this.aiService) {
          return this.performBasicEnhancement(contact);
        }

        // Use AI for enhancement
        return await this.performAIEnhancement(contact);
      },
      createErrorContext('enhanceContact', 'ContactIntelligenceService', {
        contactId,
      }),
      'Contact Enhancement'
    );
  }

  private async performBasicEnhancement(
    contact: Contact
  ): Promise<ServiceResult<EnhancementResult>> {
    const enhancements: EnhancementResult = {
      enhanced: false,
      fields: {},
      confidence: 0,
    };

    // Extract company from email domain
    if (!contact.company && contact.email) {
      const domain = this.extractDomainFromEmail(contact.email);
      if (domain && !this.isPersonalEmailDomain(domain)) {
        enhancements.fields.company = this.formatCompanyFromDomain(domain);
        enhancements.enhanced = true;
        enhancements.confidence = 0.6;
      }
    }

    // Infer seniority from job title
    if (contact.job_title) {
      const seniority = this.inferSeniorityFromTitle(contact.job_title);
      if (seniority) {
        enhancements.fields.seniority = seniority;
        enhancements.enhanced = true;
        enhancements.confidence = Math.max(enhancements.confidence, 0.5);
      }
    }

    return ServiceResultBuilder.success(enhancements);
  }

  private async performAIEnhancement(
    contact: Contact
  ): Promise<ServiceResult<EnhancementResult>> {
    try {
      const prompt = this.buildEnhancementPrompt(contact);
      const aiResult = await this.aiService!.generateCompletion(prompt, {
        temperature: 0.3,
        maxTokens: 500,
      });

      if (!aiResult.success || !aiResult.data) {
        // Fallback to basic enhancement
        return this.performBasicEnhancement(contact);
      }

      // Parse AI response
      const enhancements = this.parseAIEnhancementResponse(aiResult.data);
      return ServiceResultBuilder.success(enhancements);
    } catch (error) {
      logger.warn('AI enhancement failed, falling back to basic', { error });
      return this.performBasicEnhancement(contact);
    }
  }

  private buildEnhancementPrompt(contact: Contact): string {
    const contactInfo = [
      `Name: ${contact.first_name} ${contact.last_name}`,
      contact.email ? `Email: ${contact.email}` : '',
      contact.job_title ? `Job Title: ${contact.job_title}` : '',
      contact.company ? `Company: ${contact.company}` : '',
      contact.linkedin_url ? `LinkedIn: ${contact.linkedin_url}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    return `Analyze the following contact information and provide enhancements:

${contactInfo}

Provide the following in JSON format:
1. Suggested job title (if missing or can be improved)
2. Company name (if can be inferred)
3. Industry
4. Seniority level (Junior, Mid, Senior, Executive)
5. Location (if can be inferred)
6. Key insights about this contact

Respond ONLY with valid JSON.`;
  }

  private parseAIEnhancementResponse(response: string): EnhancementResult {
    try {
      const parsed = JSON.parse(response);
      return {
        enhanced: true,
        fields: {
          jobTitle: parsed.jobTitle,
          company: parsed.company,
          industry: parsed.industry,
          location: parsed.location,
          seniority: parsed.seniority,
        },
        insights: parsed.insights,
        confidence: 0.8,
      };
    } catch (error) {
      logger.error('Failed to parse AI enhancement response', {
        error,
        response,
      });
      return {
        enhanced: false,
        fields: {},
        confidence: 0,
      };
    }
  }

  /**
   * Generate insights about a contact
   */
  async generateInsights(
    contactId: string
  ): Promise<ServiceResult<string | null>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        if (!this.hasAISupport || !this.aiService) {
          return ServiceResultBuilder.success(null);
        }

        const contactResult = await this.contactCore.getById(contactId);
        if (!contactResult.success || !contactResult.data) {
          return ServiceResultBuilder.error('Contact not found');
        }

        const contact = contactResult.data;
        const prompt = `Generate professional insights about this contact:
Name: ${contact.first_name} ${contact.last_name}
Title: ${contact.job_title || 'Unknown'}
Company: ${contact.company || 'Unknown'}
Notes: ${contact.notes || 'None'}

Provide 2-3 actionable insights for building a relationship with this contact.`;

        const result = await this.aiService.generateCompletion(prompt, {
          temperature: 0.5,
          maxTokens: 300,
        });

        return result.success
          ? ServiceResultBuilder.success(result.data ?? null)
          : ServiceResultBuilder.success(null);
      },
      createErrorContext('generateInsights', 'ContactIntelligenceService', {
        contactId,
      }),
      'Insight Generation'
    );
  }

  /**
   * Suggest job title based on contact information
   */
  async suggestJobTitle(
    contactId: string
  ): Promise<ServiceResult<string | null>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const contactResult = await this.contactCore.getById(contactId);
        if (!contactResult.success || !contactResult.data) {
          return ServiceResultBuilder.error('Contact not found');
        }

        const contact = contactResult.data;

        // If no AI, use rule-based suggestion
        if (!this.hasAISupport || !this.aiService) {
          const suggestion = this.suggestJobTitleFromEmail(
            contact.email ?? null
          );
          return ServiceResultBuilder.success(suggestion);
        }

        // Use AI for job title suggestion
        const prompt = `Based on this email and company, suggest a likely job title:
Email: ${contact.email || 'Unknown'}
Company: ${contact.company || 'Unknown'}

Respond with only the job title, nothing else.`;

        const result = await this.aiService.generateCompletion(prompt, {
          temperature: 0.3,
          maxTokens: 50,
        });

        return result.success
          ? ServiceResultBuilder.success(result.data?.trim() || null)
          : ServiceResultBuilder.success(
              this.suggestJobTitleFromEmail(contact.email ?? null)
            );
      },
      createErrorContext('suggestJobTitle', 'ContactIntelligenceService', {
        contactId,
      }),
      'Job Title Suggestion'
    );
  }

  private suggestJobTitleFromEmail(email: string | null): string | null {
    if (!email) return null;

    const localPart = email.split('@')[0].toLowerCase();

    // Common patterns
    if (localPart.includes('ceo') || localPart.includes('chief'))
      return 'Chief Executive Officer';
    if (localPart.includes('cto')) return 'Chief Technology Officer';
    if (localPart.includes('cfo')) return 'Chief Financial Officer';
    if (localPart.includes('dev') || localPart.includes('engineer'))
      return 'Software Engineer';
    if (localPart.includes('sales')) return 'Sales Representative';
    if (localPart.includes('market')) return 'Marketing Manager';
    if (localPart.includes('support')) return 'Customer Support';
    if (localPart.includes('admin')) return 'Administrator';

    return null;
  }

  // ============================================
  // Company Extraction
  // ============================================

  /**
   * Extract company from contact information
   */
  async extractCompany(
    contactId: string
  ): Promise<ServiceResult<CompanyExtractionResult>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const contactResult = await this.contactCore.getById(contactId);
        if (!contactResult.success || !contactResult.data) {
          return ServiceResultBuilder.error('Contact not found');
        }

        const contact = contactResult.data;

        // If company already exists in contact
        if (contact.company_id && this.companyService) {
          const companyResult = await this.companyService.getById(
            contact.company_id
          );
          if (companyResult.success && companyResult.data) {
            return ServiceResultBuilder.success({
              company: companyResult.data,
              confidence: 1.0,
              source: 'existing',
            });
          }
        }

        // Try to extract from email domain
        if (contact.email) {
          const result = await this.extractCompanyFromEmail(contact.email);
          if (result.company) {
            return ServiceResultBuilder.success(result);
          }
        }

        // Use AI if available
        if (this.hasAISupport && this.aiService) {
          return await this.extractCompanyWithAI(contact);
        }

        return ServiceResultBuilder.success({
          company: null,
          confidence: 0,
          source: 'manual',
        });
      },
      createErrorContext('extractCompany', 'ContactIntelligenceService', {
        contactId,
      }),
      'Company Extraction'
    );
  }

  private async extractCompanyFromEmail(
    email: string
  ): Promise<CompanyExtractionResult> {
    const domain = this.extractDomainFromEmail(email);

    if (!domain || this.isPersonalEmailDomain(domain)) {
      return {
        company: null,
        confidence: 0,
        source: 'email_domain',
      };
    }

    if (!this.companyService) {
      // Create a basic company object without database
      const companyName = this.formatCompanyFromDomain(domain);
      return {
        company: {
          id: '',
          name: companyName,
          domain,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        } as Company,
        confidence: 0.7,
        source: 'email_domain',
      };
    }

    // Search for company by domain
    const allCompanies = await this.companyService.getAll();
    if (!allCompanies.success || !allCompanies.data) {
      return {
        company: null,
        confidence: 0,
        source: 'email_domain',
      };
    }
    const matchingCompanies = allCompanies.data.filter(
      (c) => c.domain === domain || c.website?.includes(domain)
    );
    if (matchingCompanies.length > 0) {
      return {
        company: matchingCompanies[0],
        confidence: 0.9,
        source: 'email_domain',
      };
    }

    // Create new company from domain
    const companyName = this.formatCompanyFromDomain(domain);
    const createResult = await this.companyService.create({
      name: companyName,
      domain,
    });

    return {
      company: createResult.success ? (createResult.data ?? null) : null,
      confidence: 0.7,
      source: 'email_domain',
    };
  }

  private async extractCompanyWithAI(
    contact: Contact
  ): Promise<ServiceResult<CompanyExtractionResult>> {
    const prompt = `Extract company information from this contact:
Name: ${contact.first_name} ${contact.last_name}
Email: ${contact.email || 'Unknown'}
Job Title: ${contact.job_title || 'Unknown'}
LinkedIn: ${contact.linkedin_url || 'None'}
Notes: ${contact.notes || 'None'}

Respond with JSON containing:
- company_name: string
- domain: string (if can be inferred)
- confidence: number (0-1)

Return null if no company can be determined.`;

    const aiResult = await this.aiService!.generateCompletion(prompt, {
      temperature: 0.2,
      maxTokens: 200,
    });

    if (!aiResult.success || !aiResult.data) {
      return ServiceResultBuilder.success({
        company: null,
        confidence: 0,
        source: 'ai_extraction',
      });
    }

    try {
      const parsed = JSON.parse(aiResult.data);
      if (!parsed || !parsed.company_name) {
        return ServiceResultBuilder.success({
          company: null,
          confidence: 0,
          source: 'ai_extraction',
        });
      }

      // Create or find company
      if (this.companyService) {
        const allCompanies = await this.companyService.getAll();
        if (allCompanies.success && allCompanies.data) {
          const matchingCompanies = allCompanies.data.filter((c) =>
            c.name?.toLowerCase().includes(parsed.company_name.toLowerCase())
          );
          if (matchingCompanies.length > 0) {
            return ServiceResultBuilder.success({
              company: matchingCompanies[0],
              confidence: parsed.confidence || 0.6,
              source: 'ai_extraction',
            });
          }
        }

        // Create new company
        const createResult = await this.companyService.create({
          name: parsed.company_name,
          domain: parsed.domain,
        });

        return ServiceResultBuilder.success({
          company: createResult.success ? (createResult.data ?? null) : null,
          confidence: parsed.confidence || 0.6,
          source: 'ai_extraction',
        });
      }

      // Return basic company object
      return ServiceResultBuilder.success({
        company: {
          id: '',
          name: parsed.company_name,
          domain: parsed.domain,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        } as Company,
        confidence: parsed.confidence || 0.6,
        source: 'ai_extraction',
      });
    } catch (error) {
      logger.error('Failed to parse AI company extraction', { error });
      return ServiceResultBuilder.success({
        company: null,
        confidence: 0,
        source: 'ai_extraction',
      });
    }
  }

  /**
   * Suggest company from email domain
   */
  async suggestCompanyFromEmail(
    email: string
  ): Promise<ServiceResult<Company | null>> {
    return withServiceErrorHandling(
      async () => {
        const result = await this.extractCompanyFromEmail(email);
        return ServiceResultBuilder.success(result.company);
      },
      createErrorContext(
        'suggestCompanyFromEmail',
        'ContactIntelligenceService',
        { email }
      ),
      'Company Suggestion'
    );
  }

  // ============================================
  // Relationship Analysis
  // ============================================

  /**
   * Analyze relationships for a contact
   */
  async analyzeRelationships(
    contactId: string
  ): Promise<ServiceResult<RelationshipInsight[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const contactResult = await this.contactCore.getById(contactId);
        if (!contactResult.success || !contactResult.data) {
          return ServiceResultBuilder.error('Contact not found');
        }

        const contact = contactResult.data;
        const insights: RelationshipInsight[] = [];

        // Find contacts at the same company
        if (contact.company) {
          const sameCompanyResult = await this.contactCore.searchByCompany(
            contact.company
          );
          if (sameCompanyResult.success && sameCompanyResult.data) {
            for (const colleague of sameCompanyResult.data) {
              if (colleague.id !== contactId) {
                insights.push({
                  contactId: colleague.id,
                  contactName: `${colleague.first_name} ${colleague.last_name}`,
                  relationshipType: 'colleague',
                  strength: 0.7,
                  sharedConnections: 1,
                });
              }
            }
          }
        }

        // Use AI for deeper analysis if available
        if (this.hasAISupport && this.aiService && insights.length === 0) {
          const aiInsights = await this.analyzeRelationshipsWithAI(contact);
          if (aiInsights.success && aiInsights.data) {
            insights.push(...aiInsights.data);
          }
        }

        return ServiceResultBuilder.success(insights);
      },
      createErrorContext('analyzeRelationships', 'ContactIntelligenceService', {
        contactId,
      }),
      'Relationship Analysis'
    );
  }

  private async analyzeRelationshipsWithAI(
    contact: Contact
  ): Promise<ServiceResult<RelationshipInsight[]>> {
    // This would require more context about other contacts
    // For now, return empty array
    return ServiceResultBuilder.success([]);
  }

  /**
   * Calculate influence score for a contact
   */
  async calculateInfluenceScore(
    contactId: string
  ): Promise<ServiceResult<number>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const contactResult = await this.contactCore.getById(contactId);
        if (!contactResult.success || !contactResult.data) {
          return ServiceResultBuilder.error('Contact not found');
        }

        const contact = contactResult.data;
        let score = 0;

        // Base score from job title seniority
        if (contact.job_title) {
          const seniority = this.inferSeniorityFromTitle(contact.job_title);
          switch (seniority) {
            case 'Executive':
              score += 40;
              break;
            case 'Senior':
              score += 30;
              break;
            case 'Mid':
              score += 20;
              break;
            case 'Junior':
              score += 10;
              break;
          }
        }

        // LinkedIn presence
        if (contact.linkedin_url) {
          score += 10;
        }

        // Company size (if available)
        if (contact.company_id && this.companyService) {
          const companyResult = await this.companyService.getById(
            contact.company_id
          );
          if (companyResult.success && companyResult.data) {
            const company = companyResult.data;
            if (company.size === 'enterprise') score += 20;
            else if (company.size === 'large') score += 15;
            else if (company.size === 'medium') score += 10;
            else if (company.size === 'small') score += 5;
          }
        }

        // Lead score if available
        if (contact.lead_score) {
          score += contact.lead_score * 0.3;
        }

        // Normalize to 0-100
        score = Math.min(100, Math.max(0, score));

        return ServiceResultBuilder.success(score);
      },
      createErrorContext(
        'calculateInfluenceScore',
        'ContactIntelligenceService',
        { contactId }
      ),
      'Influence Score'
    );
  }

  // ============================================
  // Helper Methods
  // ============================================

  private extractDomainFromEmail(email: string): string | null {
    const parts = email.toLowerCase().split('@');
    return parts.length === 2 ? parts[1] : null;
  }

  private isPersonalEmailDomain(domain: string): boolean {
    const personalDomains = [
      'gmail.com',
      'yahoo.com',
      'hotmail.com',
      'outlook.com',
      'aol.com',
      'icloud.com',
      'mail.com',
      'protonmail.com',
      'yandex.com',
      'zoho.com',
      'fastmail.com',
    ];
    return personalDomains.includes(domain.toLowerCase());
  }

  private formatCompanyFromDomain(domain: string): string {
    // Remove common TLDs and format
    const name =
      domain
        .replace(/\.(com|org|net|io|co|ai|app|dev)$/i, '')
        .split('.')
        .pop() || domain;

    // Capitalize first letter
    return name.charAt(0).toUpperCase() + name.slice(1);
  }

  private inferSeniorityFromTitle(title: string): string | null {
    const lowercaseTitle = title.toLowerCase();

    if (
      lowercaseTitle.includes('chief') ||
      lowercaseTitle.includes('ceo') ||
      lowercaseTitle.includes('cto') ||
      lowercaseTitle.includes('cfo') ||
      lowercaseTitle.includes('president') ||
      lowercaseTitle.includes('vp') ||
      lowercaseTitle.includes('vice president')
    ) {
      return 'Executive';
    }

    if (
      lowercaseTitle.includes('senior') ||
      lowercaseTitle.includes('sr') ||
      lowercaseTitle.includes('lead') ||
      lowercaseTitle.includes('principal') ||
      lowercaseTitle.includes('director') ||
      lowercaseTitle.includes('head')
    ) {
      return 'Senior';
    }

    if (
      lowercaseTitle.includes('junior') ||
      lowercaseTitle.includes('jr') ||
      lowercaseTitle.includes('associate') ||
      lowercaseTitle.includes('assistant') ||
      lowercaseTitle.includes('intern')
    ) {
      return 'Junior';
    }

    if (
      lowercaseTitle.includes('manager') ||
      lowercaseTitle.includes('specialist') ||
      lowercaseTitle.includes('analyst') ||
      lowercaseTitle.includes('engineer') ||
      lowercaseTitle.includes('developer')
    ) {
      return 'Mid';
    }

    return null;
  }

  /**
   * Shutdown service
   */
  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('ContactIntelligenceService shut down');
  }
}
