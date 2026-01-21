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
import {
  convertLinkedInToContact,
  convertToCompanyEntity,
  seemsLikeCompanyPage,
  isValidPersonName,
} from './helpers/EntityExtractionHelpers';

interface ServiceDependencies {
  entityService: any;
  relationshipService: any;
  aiProvider?: AIProviderManager;
  htmlParserService?: HTMLParserService;
  validatorService?: StructuredOutputValidator;
}

export class EntityExtractionService extends BaseService {
  private readonly entityService: any;
  private readonly relationshipService: any;
  private readonly aiProvider?: AIProviderManager;
  private readonly htmlParserService?: HTMLParserService;
  private readonly validatorService?: StructuredOutputValidator;

  constructor(db: DatabaseService, dependencies: ServiceDependencies) {
    super('EntityExtractionService', db);
    this.entityService = dependencies.entityService;
    this.relationshipService = dependencies.relationshipService;
    this.aiProvider = dependencies.aiProvider;
    this.htmlParserService = dependencies.htmlParserService;
    this.validatorService = dependencies.validatorService;
  }

  protected async initializeService(): Promise<void> {
    // Initialize any services if needed
  }

  /**
   * Extract entities from unstructured text and HTML
   */
  async extractEntities(
    options: EntityExtractionOptions
  ): Promise<ServiceResult<ExtractedEntity[]>> {
    return safeExecute(
      async () => {
        const {
          html,
          url,
          entity_types,
          confidence_threshold = 0.7,
          use_llm = true,
          parse_html = true,
        } = options;

        let { text } = options;
        const extractedEntities: ExtractedEntity[] = [];

        // Extract from HTML if available
        if (html && parse_html && this.htmlParserService) {
          text = await this.extractTextFromHTML(html, text);
          await this.extractStructuredHTMLEntities(
            html,
            url,
            extractedEntities
          );
        }

        // Extract using LLM
        if (use_llm && text) {
          await this.extractLLMEntities(
            text,
            entity_types,
            confidence_threshold,
            extractedEntities
          );
        }

        // Extract using regex patterns
        if (text) {
          this.extractRegexEntities(text, entity_types, extractedEntities);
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

  private async extractTextFromHTML(
    html: string,
    existingText?: string
  ): Promise<string> {
    if (!this.htmlParserService) return existingText || '';
    const parsedResult = await this.htmlParserService.cleanForLLM(html);
    if (!parsedResult.data) return existingText || '';
    return existingText
      ? `${existingText}\n\n${parsedResult.data}`
      : parsedResult.data;
  }

  private async extractStructuredHTMLEntities(
    html: string,
    url: string | undefined,
    entities: ExtractedEntity[]
  ): Promise<void> {
    if (!this.htmlParserService) return;

    if (url?.includes('linkedin.com')) {
      const linkedInResult =
        await this.htmlParserService.parseLinkedInProfile(html);
      if (linkedInResult.data) {
        const contact = convertLinkedInToContact(linkedInResult.data, url);
        if (contact) entities.push(contact);
      }
    }

    if (seemsLikeCompanyPage(html)) {
      const companyResult = await this.htmlParserService.parseCompanyData(html);
      if (companyResult.data) {
        const company = convertToCompanyEntity(companyResult.data);
        if (company) entities.push(company);
      }
    }
  }

  private async extractLLMEntities(
    text: string,
    entityTypes: string[] | undefined,
    confidenceThreshold: number,
    entities: ExtractedEntity[]
  ): Promise<void> {
    if (!this.aiProvider || text.length <= 50) return;

    const llmEntities = await this.aiProvider.extractEntities(
      text,
      entityTypes || ['Contact', 'Company', 'Email', 'Phone']
    );

    if (llmEntities.length === 0) return;

    if (this.validatorService) {
      await this.extractValidatedLLMEntities(
        llmEntities,
        text,
        confidenceThreshold,
        entities
      );
    } else {
      this.extractUnvalidatedLLMEntities(llmEntities, text, entities);
    }
  }

  private async extractValidatedLLMEntities(
    llmEntities: any[],
    text: string,
    confidenceThreshold: number,
    entities: ExtractedEntity[]
  ): Promise<void> {
    const validationResults = await this.validatorService!.validateEntities(
      llmEntities,
      {
        confidence_threshold: confidenceThreshold,
      }
    );

    if (!validationResults.data) return;

    for (const result of validationResults.data) {
      if (result.success && result.data) {
        entities.push({
          type: result.data.type,
          name: result.data.name,
          properties: result.data.properties,
          confidence: result.data.confidence || 0.8,
          source_text: text.substring(0, 200),
        } as ExtractedEntity);
      }
    }
  }

  private extractUnvalidatedLLMEntities(
    llmEntities: any[],
    text: string,
    entities: ExtractedEntity[]
  ): void {
    for (const entity of llmEntities) {
      if (entity.type && entity.name) {
        entities.push({
          type: entity.type,
          name: entity.name,
          properties: entity.properties || {},
          confidence: entity.confidence || 0.8,
          source_text: text.substring(0, 200),
        } as ExtractedEntity);
      }
    }
  }

  /**
   * Extract entities using regex patterns
   */
  private extractRegexEntities(
    text: string,
    entityTypes: string[] | undefined,
    entities: ExtractedEntity[]
  ): void {
    const shouldExtract = (type: string) =>
      !entityTypes || entityTypes.includes(type);

    if (shouldExtract('Email')) {
      this.extractEmails(text, entities);
    }
    if (shouldExtract('Phone')) {
      this.extractPhones(text, entities);
    }
    if (shouldExtract('Company')) {
      this.extractCompanies(text, entities);
    }
    if (shouldExtract('Contact')) {
      this.extractContacts(text, entities);
    }
  }

  /**
   * Extract email addresses
   */
  private extractEmails(text: string, entities: ExtractedEntity[]): void {
    const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
    this.extractWithRegex(text, emailRegex, entities, (match) => ({
      type: 'Email',
      name: match[0],
      properties: { address: match[0] },
      confidence: 0.95,
    }));
  }

  /**
   * Extract phone numbers
   */
  private extractPhones(text: string, entities: ExtractedEntity[]): void {
    const phoneRegex =
      /(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g;
    this.extractWithRegex(text, phoneRegex, entities, (match) => ({
      type: 'Phone',
      name: match[0],
      properties: { number: match[0].replace(/\D/g, '') },
      confidence: 0.85,
    }));
  }

  /**
   * Generic regex extraction helper
   */
  private extractWithRegex(
    text: string,
    regex: RegExp,
    entities: ExtractedEntity[],
    createEntity: (match: RegExpExecArray) => Partial<ExtractedEntity>
  ): void {
    let match;
    while ((match = regex.exec(text)) !== null) {
      const entity = createEntity(match);
      entities.push({
        ...entity,
        source_text: entity.source_text || match[0],
        position: {
          start: match.index,
          end: match.index + match[0].length,
        },
      } as ExtractedEntity);
    }
  }

  /**
   * Extract company names
   */
  private extractCompanies(text: string, entities: ExtractedEntity[]): void {
    const companyPatterns = [
      /\b([A-Z][a-z]+ (?:Inc|LLC|Corp|Corporation|Co|Company|Ltd|Limited)\.?)/g,
      /\b([A-Z][A-Za-z]+ & [A-Z][A-Za-z]+)/g,
      /\b([A-Z][a-z]+ [A-Z][a-z]+ (?:Inc|LLC|Corp|Co)\.?)/g,
    ];

    companyPatterns.forEach((pattern) => {
      this.extractWithRegex(text, pattern, entities, (match) => ({
        type: 'Company',
        name: match[1],
        properties: { name: match[1], company_name: match[1] },
        confidence: 0.75,
      }));
    });
  }

  /**
   * Extract person names
   */
  private extractContacts(text: string, entities: ExtractedEntity[]): void {
    const namePattern = /\b([A-Z][a-z]+ [A-Z][a-z]+)\b/g;
    const skipWords = ['The', 'And', 'Inc', 'LLC', 'Corp', 'Ltd', 'Co'];

    this.extractWithRegex(text, namePattern, entities, (match) => {
      const fullName = match[1];
      if (!isValidPersonName(fullName, skipWords)) {
        return { type: 'Contact', name: '', confidence: 0 };
      }

      const nameParts = fullName.split(' ');
      return {
        type: 'Contact',
        name: fullName,
        properties: {
          first_name: nameParts[0],
          last_name: nameParts.slice(1).join(' '),
          full_name: fullName,
        },
        confidence: 0.65,
      };
    });
  }

  /**
   * Extract entities from HTML content
   */
  async extractEntitiesFromHTML(html: string): Promise<ServiceResult<any[]>> {
    return safeExecute(
      async () => {
        const parsed = await this.parseHTMLContent(html);
        if (!parsed) return [];

        const entities: any[] = [];

        await this.extractLinkedInFromHTML(html, parsed, entities);
        await this.extractCompanyFromHTML(html, entities);
        await this.extractGeneralEntitiesFromHTML(parsed, entities);

        return entities;
      },
      {
        service: this.serviceName,
        operation: 'extractEntitiesFromHTML',
      }
    );
  }

  /**
   * Parse HTML content
   */
  private async parseHTMLContent(html: string): Promise<any | null> {
    if (!this.htmlParserService) return null;

    const parseResult = await this.htmlParserService.parseHTML(html);
    return parseResult.success && parseResult.data ? parseResult.data : null;
  }

  /**
   * Extract LinkedIn profile from HTML
   */
  private async extractLinkedInFromHTML(
    html: string,
    parsed: any,
    entities: any[]
  ): Promise<void> {
    const isLinkedIn =
      parsed.title?.includes('LinkedIn') || html.includes('linkedin.com');

    if (!isLinkedIn || !this.htmlParserService) return;

    const profileResult =
      await this.htmlParserService.parseLinkedInProfile(html);

    if (profileResult?.success && profileResult.data) {
      const contactEntity = convertLinkedInToContact(
        profileResult.data,
        profileResult.data.profileUrl || ''
      );
      if (contactEntity) entities.push(contactEntity);
    }
  }

  /**
   * Extract company data from HTML
   */
  private async extractCompanyFromHTML(
    html: string,
    entities: any[]
  ): Promise<void> {
    if (!seemsLikeCompanyPage(html) || !this.htmlParserService) return;

    const companyResult = await this.htmlParserService.parseCompanyData(html);

    if (companyResult.success && companyResult.data) {
      const companyEntity = convertToCompanyEntity(companyResult.data);
      if (companyEntity) entities.push(companyEntity);
    }
  }

  /**
   * Extract general entities from parsed HTML
   */
  private async extractGeneralEntitiesFromHTML(
    parsed: any,
    entities: any[]
  ): Promise<void> {
    const extractResult = await this.extractEntities({
      text: parsed.text,
      context: 'web_content',
    });

    if (extractResult.success && extractResult.data) {
      entities.push(...extractResult.data);
    }
  }

  /**
   * Process LinkedIn profile HTML
   */
  async processLinkedInProfile(html: string): Promise<ServiceResult<any>> {
    return safeExecute(
      async () => {
        this.ensureHTMLParserAvailable();
        const profileData = await this.parseLinkedInProfile(html);
        const contactEntity = convertLinkedInToContact(
          profileData,
          profileData.profileUrl || ''
        );
        if (!contactEntity) {
          throw new Error('Failed to convert LinkedIn profile to contact');
        }

        const createdContact = await this.entityService.createEntity(
          'Contact',
          contactEntity.properties
        );

        await this.createExperienceRelationships(
          profileData.experience,
          createdContact.data!.id
        );

        return createdContact.data;
      },
      { service: this.serviceName, operation: 'processLinkedInProfile' }
    );
  }

  /**
   * Process company website HTML
   */
  async processCompanyWebsite(html: string): Promise<ServiceResult<any>> {
    return safeExecute(
      async () => {
        this.ensureHTMLParserAvailable();
        const companyData = await this.parseCompanyWebsite(html);
        const companyEntity = convertToCompanyEntity(companyData);
        if (!companyEntity) {
          throw new Error('Failed to convert company data');
        }
        return await this.entityService.createEntity(
          'Company',
          companyEntity.properties
        );
      },
      { service: this.serviceName, operation: 'processCompanyWebsite' }
    );
  }

  /**
   * Ensure HTML parser service is available
   */
  private ensureHTMLParserAvailable(): void {
    if (!this.htmlParserService) {
      throw new Error('HTMLParserService not initialized');
    }
  }

  /**
   * Parse LinkedIn profile from HTML
   */
  private async parseLinkedInProfile(
    html: string
  ): Promise<LinkedInProfileData> {
    const profileResult =
      await this.htmlParserService!.parseLinkedInProfile(html);
    if (!profileResult.success || !profileResult.data) {
      throw new Error('Failed to extract LinkedIn profile data');
    }
    return profileResult.data;
  }

  /**
   * Parse company website from HTML
   */
  private async parseCompanyWebsite(html: string): Promise<CompanyData> {
    const companyResult = await this.htmlParserService!.parseCompanyData(html);
    if (!companyResult.success || !companyResult.data) {
      throw new Error('Failed to extract company data');
    }
    return companyResult.data;
  }

  /**
   * Create work experience relationships
   */
  private async createExperienceRelationships(
    experience:
      | Array<{ company?: string; title?: string; duration?: string }>
      | undefined,
    contactId: string
  ): Promise<void> {
    if (!experience) return;

    for (const exp of experience) {
      const companyEntity = await this.entityService.createEntity('Company', {
        company_name: exp.company,
      });

      await this.relationshipService.createRelation(
        contactId,
        companyEntity.data!.id,
        'works_at',
        { title: exp.title, duration: exp.duration }
      );
    }
  }
}
