/**
 * EntityExtractionService - Specialized service for entity extraction from text and HTML
 *
 * This service handles:
 * - Extracting entities from unstructured text using regex and LLM
 * - Processing HTML content to extract structured data
 * - Converting LinkedIn profiles and company websites to entities
 * - Pattern-based extraction for emails, phones, companies, and contacts
 *
 * Part of the IntelligenceService facade architecture
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import type { EntityType } from '../EntityService.types';
import type { TransformersService } from '../TransformersService';
import type { AIProviderManager } from '../../ai/AIProviderManager';
import type {
  HTMLParserService,
  LinkedInProfileData,
  CompanyData,
} from '../HTMLParserService';
import type { StructuredOutputValidator } from '../StructuredOutputValidator';
import type {
  EntityExtractionOptions,
  ExtractedEntity,
} from '../IntelligenceService.types';
import { safeExecute } from '../../../utils/modernErrorHandling';

export class EntityExtractionService extends BaseService {
  constructor(
    db: DatabaseService,
    private entityService: any, // Will be injected
    private relationshipService: any, // Will be injected
    private aiProvider?: AIProviderManager | TransformersService, // AI provider (new abstraction or legacy)
    private htmlParserService?: HTMLParserService, // Optional HTML parser service
    private validatorService?: StructuredOutputValidator // Optional validator service
  ) {
    super('EntityExtractionService', db);
  }

  protected async initializeService(): Promise<void> {
    // Initialize any services if needed
  }

  /**
   * Type guard to check if provider is AIProviderManager
   */
  private isAIProviderManager(provider: any): provider is AIProviderManager {
    return provider && typeof provider.getActiveProvider === 'function';
  }

  /**
   * Extract entities from unstructured text and HTML
   */
  async extractEntities(
    options: EntityExtractionOptions
  ): Promise<ServiceResult<ExtractedEntity[]>> {
    return safeExecute(
      async () => {
        let {
          text,
          html,
          url,
          entity_types,
          confidence_threshold = 0.7,
          use_llm = true,
          parse_html = true,
        } = options;

        const extractedEntities: ExtractedEntity[] = [];

        // If HTML is provided and parsing is enabled, extract clean text
        if (html && parse_html && this.htmlParserService) {
          const parsedResult = await this.htmlParserService.cleanForLLM(html);
          if (parsedResult.data) {
            text = text ? `${text}\n\n${parsedResult.data}` : parsedResult.data;
          }

          // Try to extract LinkedIn profile data if URL suggests it
          if (url?.includes('linkedin.com')) {
            const linkedInResult =
              await this.htmlParserService.parseLinkedInProfile(html);
            if (linkedInResult.data) {
              const contact = this.convertLinkedInToContact(
                linkedInResult.data,
                url
              );
              if (contact) {
                extractedEntities.push(contact);
              }
            }
          }

          // Try to extract company data if HTML suggests it's a company page
          if (this.seemsLikeCompanyPage(html)) {
            const companyResult =
              await this.htmlParserService.parseCompanyData(html);
            if (companyResult.data) {
              const company = this.convertToCompanyEntity(companyResult.data);
              if (company) {
                extractedEntities.push(company);
              }
            }
          }
        }

        // Use LLM for advanced extraction if available
        if (use_llm && this.aiProvider && text && text.length > 50) {
          let llmEntities: any[] = [];

          // Use AIProviderManager if available (new abstraction)
          if (this.isAIProviderManager(this.aiProvider)) {
            llmEntities = await this.aiProvider.extractEntities(
              text,
              entity_types || ['Contact', 'Company', 'Email', 'Phone']
            );
          } else {
            // Use TransformersService (legacy)
            const llmResult = await (this.aiProvider as TransformersService).extractEntitiesWithLLM(
              text,
              entity_types || ['Contact', 'Company', 'Email', 'Phone']
            );
            llmEntities = llmResult.data || [];
          }

          if (llmEntities.length > 0) {
            // Validate LLM results if validator is available
            if (this.validatorService) {
              const validationResults =
                await this.validatorService.validateEntities(llmEntities, {
                  confidence_threshold,
                });

              if (validationResults.data) {
                for (const result of validationResults.data) {
                  if (result.success && result.data) {
                    extractedEntities.push({
                      type: result.data.type,
                      name: result.data.name,
                      properties: result.data.properties,
                      confidence: result.data.confidence || 0.8,
                      source_text: text.substring(0, 200),
                    } as ExtractedEntity);
                  }
                }
              }
            } else {
              // Use LLM results without validation
              for (const entity of llmEntities) {
                if (entity.type && entity.name) {
                  extractedEntities.push({
                    type: entity.type,
                    name: entity.name,
                    properties: entity.properties || {},
                    confidence: entity.confidence || 0.8,
                    source_text: text.substring(0, 200),
                  } as ExtractedEntity);
                }
              }
            }
          }
        }

        // Fall back to regex-based extraction for basic patterns if we have text
        if (text) {
          // Extract email addresses
          if (!entity_types || entity_types.includes('Email')) {
            const emailRegex =
              /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
            let match;
            while ((match = emailRegex.exec(text)) !== null) {
              extractedEntities.push({
                type: 'Email',
                name: match[0],
                properties: { address: match[0] },
                confidence: 0.95,
                source_text: match[0],
                position: {
                  start: match.index,
                  end: match.index + match[0].length,
                },
              });
            }
          }

          // Extract phone numbers
          if (!entity_types || entity_types.includes('Phone')) {
            const phoneRegex =
              /(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g;
            let match;
            while ((match = phoneRegex.exec(text)) !== null) {
              extractedEntities.push({
                type: 'Phone',
                name: match[0],
                properties: { number: match[0].replace(/\D/g, '') },
                confidence: 0.85,
                source_text: match[0],
                position: {
                  start: match.index,
                  end: match.index + match[0].length,
                },
              });
            }
          }

          // Extract company names (simple pattern-based approach)
          if (!entity_types || entity_types.includes('Company')) {
            const companyPatterns = [
              /\b([A-Z][a-z]+ (?:Inc|LLC|Corp|Corporation|Co|Company|Ltd|Limited)\.?)/g,
              /\b([A-Z][A-Za-z]+ & [A-Z][A-Za-z]+)/g,
              /\b([A-Z][a-z]+ [A-Z][a-z]+ (?:Inc|LLC|Corp|Co)\.?)/g,
            ];

            for (const pattern of companyPatterns) {
              let match;
              while ((match = pattern.exec(text)) !== null) {
                extractedEntities.push({
                  type: 'Company',
                  name: match[1],
                  properties: { name: match[1], company_name: match[1] },
                  confidence: 0.75,
                  source_text: match[0],
                  position: {
                    start: match.index,
                    end: match.index + match[0].length,
                  },
                });
              }
            }
          }

          // Extract person names (basic approach)
          if (!entity_types || entity_types.includes('Contact')) {
            const namePattern = /\b([A-Z][a-z]+ [A-Z][a-z]+)\b/g;
            let match;
            while ((match = namePattern.exec(text)) !== null) {
              const fullName = match[1];
              const nameParts = fullName.split(' ');

              // Skip if it looks like a company or common words
              const skipWords = ['The', 'And', 'Inc', 'LLC', 'Corp', 'Ltd', 'Co'];
              if (!skipWords.some((word) => fullName.includes(word))) {
                extractedEntities.push({
                  type: 'Contact',
                  name: fullName,
                  properties: {
                    first_name: nameParts[0],
                    last_name: nameParts.slice(1).join(' '),
                    full_name: fullName,
                  },
                  confidence: 0.65,
                  source_text: fullName,
                  position: {
                    start: match.index,
                    end: match.index + match[0].length,
                  },
                });
              }
            }
          }
        }

        // Filter by confidence threshold
        return extractedEntities.filter(
          (entity) => entity.confidence >= confidence_threshold
        );
      },
      {
        service: this.serviceName,
        operation: 'extractEntities',
      }
    );
  }

  /**
   * Extract entities from HTML content
   */
  async extractEntitiesFromHTML(html: string): Promise<ServiceResult<any[]>> {
    return safeExecute(
      async () => {
        // Parse HTML
        if (!this.htmlParserService) {
          return [];
        }
        const parseResult = await this.htmlParserService.parseHTML(html);
        if (!parseResult.success || !parseResult.data) {
          return [];
        }

        const parsed = parseResult.data;
        const entities: any[] = [];

        // Check if it's a LinkedIn profile
        if (
          parsed.title?.includes('LinkedIn') ||
          html.includes('linkedin.com')
        ) {
          const profileResult = this.htmlParserService ?
            await this.htmlParserService.parseLinkedInProfile(html) : null;
          if (profileResult && profileResult.success && profileResult.data) {
            const contactEntity = this.convertLinkedInToContact(
              profileResult.data,
              profileResult.data.profileUrl || ''
            );
            if (contactEntity) {
              entities.push(contactEntity);
            }
          }
        }

        // Check if it's a company page
        if (this.seemsLikeCompanyPage(html) && this.htmlParserService) {
          const companyResult =
            await this.htmlParserService.parseCompanyData(html);
          if (companyResult.success && companyResult.data) {
            const companyEntity = this.convertToCompanyEntity(
              companyResult.data
            );
            if (companyEntity) {
              entities.push(companyEntity);
            }
          }
        }

        // Extract general entities using LLM
        const extractResult = await this.extractEntities({
          text: parsed.text,
          context: 'web_content'
        });
        if (extractResult.success && extractResult.data) {
          entities.push(...extractResult.data);
        }

        return entities;
      },
      {
        service: this.serviceName,
        operation: 'extractEntitiesFromHTML',
      }
    );
  }

  /**
   * Process LinkedIn profile HTML
   */
  async processLinkedInProfile(html: string): Promise<ServiceResult<any>> {
    return safeExecute(
      async () => {
        if (!this.htmlParserService) {
          throw new Error('HTMLParserService not initialized');
        }
        const profileResult =
          await this.htmlParserService.parseLinkedInProfile(html);
        if (!profileResult.success || !profileResult.data) {
          throw new Error('Failed to extract LinkedIn profile data');
        }

        const contactEntity = this.convertLinkedInToContact(
          profileResult.data,
          profileResult.data.profileUrl || ''
        );
        if (!contactEntity) {
          throw new Error('Failed to convert LinkedIn profile to contact');
        }
        const createdContact = await this.entityService.createEntity(
          'Contact',
          contactEntity.properties
        );

        // Create related entities
        if (profileResult.data.experience) {
          for (const exp of profileResult.data.experience) {
            // Create or find company entity
            const companyEntity = await this.entityService.createEntity(
              'Company',
              {
                company_name: exp.company,
              }
            );

            // Create relationship
            await this.relationshipService.createRelation(
              createdContact.data!.id,
              companyEntity.data!.id,
              'works_at',
              {
                title: exp.title,
                duration: exp.duration,
              }
            );
          }
        }

        return createdContact.data;
      },
      {
        service: this.serviceName,
        operation: 'processLinkedInProfile',
      }
    );
  }

  /**
   * Process company website HTML
   */
  async processCompanyWebsite(html: string): Promise<ServiceResult<any>> {
    return safeExecute(
      async () => {
        if (!this.htmlParserService) {
          throw new Error('HTMLParserService not initialized');
        }
        const companyResult =
          await this.htmlParserService.parseCompanyData(html);
        if (!companyResult.success || !companyResult.data) {
          throw new Error('Failed to extract company data');
        }

        const companyEntity = this.convertToCompanyEntity(companyResult.data);
        if (!companyEntity) {
          throw new Error('Failed to convert company data');
        }
        return await this.entityService.createEntity(
          'Company',
          companyEntity.properties
        );
      },
      {
        service: this.serviceName,
        operation: 'processCompanyWebsite',
      }
    );
  }

  /**
   * Convert LinkedIn profile data to Contact entity
   */
  private convertLinkedInToContact(
    profile: LinkedInProfileData,
    profileUrl: string
  ): ExtractedEntity | null {
    if (!profile.name) return null;

    const nameParts = profile.name.split(' ');
    const properties: any = {
      full_name: profile.name,
      first_name: nameParts[0] || '',
      last_name: nameParts.slice(1).join(' ') || '',
    };

    if (profile.headline) properties.title = profile.headline;
    if (profile.location) properties.location = profile.location;
    if (profile.about) properties.bio = profile.about;
    if (profileUrl) properties.linkedin_url = profileUrl;
    if (profile.imageUrl) properties.image_url = profile.imageUrl;

    // Add experience as company if available
    if (profile.experience && profile.experience.length > 0) {
      const currentJob = profile.experience[0];
      if (currentJob.company) properties.company = currentJob.company;
      if (currentJob.title) properties.job_title = currentJob.title;
    }

    // Add skills as tags
    if (profile.skills) properties.tags = profile.skills;

    return {
      type: 'Contact',
      name: profile.name,
      properties,
      confidence: 0.9,
      source_text: `LinkedIn profile: ${profile.name}`,
    };
  }

  /**
   * Convert company data to Company entity
   */
  private convertToCompanyEntity(company: CompanyData): ExtractedEntity | null {
    if (!company.name) return null;

    const properties: any = {
      company_name: company.name,
    };

    if (company.description) properties.description = company.description;
    if (company.industry) properties.industry = company.industry;
    if (company.website) properties.website = company.website;
    if (company.location) properties.location = company.location;
    if (company.size) properties.size = company.size;
    if (company.founded) properties.founded = company.founded;
    if (company.logo) properties.logo_url = company.logo;
    if (company.specialties) properties.specialties = company.specialties;
    if (company.socialLinks) {
      if (company.socialLinks.linkedin)
        properties.linkedin_url = company.socialLinks.linkedin;
      if (company.socialLinks.twitter)
        properties.twitter_url = company.socialLinks.twitter;
    }

    return {
      type: 'Company',
      name: company.name,
      properties,
      confidence: 0.85,
      source_text: `Company data: ${company.name}`,
    };
  }

  /**
   * Check if HTML content seems like a company page
   */
  private seemsLikeCompanyPage(html: string): boolean {
    const companyIndicators = [
      'about us',
      'our company',
      'company overview',
      'founded in',
      'headquarters',
      'employees',
      'our mission',
      'leadership team',
      'careers',
      'contact us',
    ];

    const lowerHTML = html.toLowerCase();
    const matches = companyIndicators.filter((indicator) =>
      lowerHTML.includes(indicator)
    );
    return matches.length >= 3;
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}