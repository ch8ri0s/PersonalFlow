// SPDX-License-Identifier: EUPL-1.2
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
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { AIProviderManager } from '../../ai/AIProviderManager';
import type { LLMProviderRegistry } from '../../ai/LLMProviderRegistry';
import type { SettingsService } from '../SettingsService';
import type { HTMLParserService } from '../HTMLParserService';
import type { StructuredOutputValidator } from '../StructuredOutputValidator';
import type {
  EntityExtractionOptions,
  ExtractedEntity,
} from '../IntelligenceService.types';
import { tryRegistryExtraction } from './helpers/LLMExtractionHelpers';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { logger } from '../../../utils/logger';
import {
  convertLinkedInToContact,
  convertToCompanyEntity,
  isValidPersonName,
} from './helpers/EntityExtractionHelpers';
import {
  extractTextFromHTML,
  extractStructuredHTMLEntities,
  parseHTMLContent,
  extractLinkedInFromHTML,
  extractCompanyFromHTML,
  parseLinkedInProfile,
  parseCompanyWebsite,
} from './helpers/HTMLExtractionHelpers';
import {
  ExtractionQueue,
  type QueueStatus,
  type ProgressListener,
} from './ExtractionQueue';
import type { SuggestionApprovalService } from '../workflows/SuggestionApprovalService';
import type {
  CreateSuggestionInput,
  SuggestionType,
} from '../../../repositories/AISuggestionRepository';

interface ServiceDependencies {
  entityService: any;
  relationshipService: any;
  aiProvider?: AIProviderManager;
  htmlParserService?: HTMLParserService;
  validatorService?: StructuredOutputValidator;
  suggestionService?: SuggestionApprovalService;
  llmRegistry?: LLMProviderRegistry;
  settingsService?: SettingsService;
}

export class EntityExtractionService extends BaseService {
  private readonly entityService: any;
  private readonly relationshipService: any;
  private readonly aiProvider?: AIProviderManager;
  private readonly htmlParserService?: HTMLParserService;
  private readonly validatorService?: StructuredOutputValidator;
  private readonly suggestionService?: SuggestionApprovalService;
  private readonly llmRegistry?: LLMProviderRegistry;
  private readonly settingsService?: SettingsService;
  private readonly extractionQueue: ExtractionQueue;

  constructor(db: IDatabaseAccess, dependencies: ServiceDependencies) {
    super('EntityExtractionService', db as any);
    this.entityService = dependencies.entityService;
    this.relationshipService = dependencies.relationshipService;
    this.aiProvider = dependencies.aiProvider;
    this.htmlParserService = dependencies.htmlParserService;
    this.validatorService = dependencies.validatorService;
    this.suggestionService = dependencies.suggestionService;
    this.llmRegistry = dependencies.llmRegistry;
    this.settingsService = dependencies.settingsService;

    // Initialize extraction queue with processor
    this.extractionQueue = new ExtractionQueue({
      maxSize: 50,
      estimatedProcessingTimeMs: 2000,
    });
    this.extractionQueue.setProcessor(this.processExtractionRequest.bind(this));
  }

  protected async initializeService(): Promise<void> {
    /* Queue ready after construction */
  }

  private async processExtractionRequest(
    options: EntityExtractionOptions
  ): Promise<ServiceResult<ExtractedEntity[]>> {
    return this.extractEntities(options);
  }

  async enqueueExtraction(
    options: EntityExtractionOptions,
    priority = 0
  ): Promise<ServiceResult<string>> {
    return safeExecute(
      async () => await this.extractionQueue.enqueue(options, priority),
      { service: this.serviceName, operation: 'enqueueExtraction' }
    );
  }

  async getExtractionResult(
    requestId: string
  ): Promise<ServiceResult<ExtractedEntity[]>> {
    return safeExecute(
      async () => {
        const result = await this.extractionQueue.getResult(requestId);
        if (!result.success)
          throw new Error(result.error || 'Extraction failed');
        return result.data || [];
      },
      { service: this.serviceName, operation: 'getExtractionResult' }
    );
  }

  cancelExtraction(requestId: string): ServiceResult<boolean> {
    return { success: true, data: this.extractionQueue.cancel(requestId) };
  }
  getQueueStatus(): QueueStatus {
    return this.extractionQueue.getStatus();
  }
  getQueuePosition(requestId: string): number {
    return this.extractionQueue.getPosition(requestId);
  }
  addProgressListener(listener: ProgressListener): void {
    this.extractionQueue.addProgressListener(listener);
  }
  removeProgressListener(listener: ProgressListener): void {
    this.extractionQueue.removeProgressListener(listener);
  }

  /**
   * Extract entities and stage them as suggestions for human review
   */
  async extractAndStageSuggestions(
    options: EntityExtractionOptions & { sourceContext?: string }
  ): Promise<ServiceResult<string[]>> {
    return safeExecute(
      async () => {
        const extractResult = await this.extractEntities(options);
        if (!extractResult.success || !extractResult.data) {
          throw new Error(extractResult.error || 'Extraction failed');
        }

        const entities = extractResult.data;
        if (entities.length === 0) return [];

        if (this.suggestionService) {
          return await this.stageAsSuggestions(
            entities,
            options.sourceContext || 'entity_extraction'
          );
        }

        logger.warn('SuggestionService not available - entities not staged');
        return [];
      },
      { service: this.serviceName, operation: 'extractAndStageSuggestions' }
    );
  }

  private async stageAsSuggestions(
    entities: ExtractedEntity[],
    sourceContext: string
  ): Promise<string[]> {
    if (!this.suggestionService) {
      throw new Error('SuggestionService not available');
    }

    const suggestionInputs: CreateSuggestionInput[] = entities.map(
      (entity) => ({
        suggestionType: this.mapEntityTypeToSuggestionType(entity.type),
        payload: { ...entity.properties, name: entity.name },
        confidence: entity.confidence,
        sourceContext,
      })
    );

    const result =
      await this.suggestionService.createSuggestions(suggestionInputs);
    if (!result.success || !result.data) {
      throw new Error(result.error || 'Failed to create suggestions');
    }

    return result.data.map((s) => s.id);
  }

  private mapEntityTypeToSuggestionType(entityType: string): SuggestionType {
    const typeMap: Record<string, SuggestionType> = {
      Contact: 'contact',
      Company: 'company',
      Email: 'email',
      Phone: 'phone',
      Relation: 'relationship',
    };
    return typeMap[entityType] || 'contact';
  }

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

        if (html && parse_html && this.htmlParserService) {
          text = await extractTextFromHTML(this.htmlParserService, html, text);
          await extractStructuredHTMLEntities(
            this.htmlParserService,
            html,
            url,
            extractedEntities
          );
        }

        if (use_llm && text) {
          await this.extractLLMEntities(
            text,
            entity_types,
            confidence_threshold,
            extractedEntities
          );
        }

        if (text) {
          this.extractRegexEntities(text, entity_types, extractedEntities);
        }

        return extractedEntities.filter(
          (entity) => entity.confidence >= confidence_threshold
        );
      },
      { service: this.serviceName, operation: 'extractEntities' }
    );
  }

  private async extractLLMEntities(
    text: string,
    entityTypes: string[] | undefined,
    confidenceThreshold: number,
    entities: ExtractedEntity[]
  ): Promise<void> {
    if (text.length <= 50) return;

    const types = entityTypes || ['Contact', 'Company', 'Email', 'Phone'];

    // Feature-flag routing (Story 29.5, AC #5, #6)
    const registryResult = await tryRegistryExtraction(
      text,
      types,
      this.llmRegistry,
      this.settingsService
    );
    if (registryResult.handled) {
      if (registryResult.entities) entities.push(...registryResult.entities);
      return;
    }

    // Existing SLM path via AIProviderManager
    if (!this.aiProvider) return;

    const llmEntities = await this.aiProvider.extractEntities(text, types);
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
      { confidence_threshold: confidenceThreshold }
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

  private extractRegexEntities(
    text: string,
    entityTypes: string[] | undefined,
    entities: ExtractedEntity[]
  ): void {
    const shouldExtract = (type: string) =>
      !entityTypes || entityTypes.includes(type);
    if (shouldExtract('Email')) this.extractEmails(text, entities);
    if (shouldExtract('Phone')) this.extractPhones(text, entities);
    if (shouldExtract('Company')) this.extractCompanies(text, entities);
    if (shouldExtract('Contact')) this.extractContacts(text, entities);
  }

  private extractEmails(text: string, entities: ExtractedEntity[]): void {
    this.extractWithRegex(
      text,
      /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g,
      entities,
      (match) => ({
        type: 'Email',
        name: match[0],
        properties: { address: match[0] },
        confidence: 0.95,
      })
    );
  }

  private extractPhones(text: string, entities: ExtractedEntity[]): void {
    this.extractWithRegex(
      text,
      /(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g,
      entities,
      (match) => ({
        type: 'Phone',
        name: match[0],
        properties: { number: match[0].replace(/\D/g, '') },
        confidence: 0.85,
      })
    );
  }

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
        position: { start: match.index, end: match.index + match[0].length },
      } as ExtractedEntity);
    }
  }

  private extractCompanies(text: string, entities: ExtractedEntity[]): void {
    [
      /\b([A-Z][a-z]+ (?:Inc|LLC|Corp|Corporation|Co|Company|Ltd|Limited)\.?)/g,
      /\b([A-Z][A-Za-z]+ & [A-Z][A-Za-z]+)/g,
      /\b([A-Z][a-z]+ [A-Z][a-z]+ (?:Inc|LLC|Corp|Co)\.?)/g,
    ].forEach((pattern) => {
      this.extractWithRegex(text, pattern, entities, (match) => ({
        type: 'Company',
        name: match[1],
        properties: { name: match[1], company_name: match[1] },
        confidence: 0.75,
      }));
    });
  }

  private extractContacts(text: string, entities: ExtractedEntity[]): void {
    const skipWords = ['The', 'And', 'Inc', 'LLC', 'Corp', 'Ltd', 'Co'];
    this.extractWithRegex(
      text,
      /\b([A-Z][a-z]+ [A-Z][a-z]+)\b/g,
      entities,
      (match) => {
        const fullName = match[1];
        if (!isValidPersonName(fullName, skipWords))
          return { type: 'Contact', name: '', confidence: 0 };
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
      }
    );
  }

  async extractEntitiesFromHTML(html: string): Promise<ServiceResult<any[]>> {
    return safeExecute(
      async () => {
        const parsed = await parseHTMLContent(this.htmlParserService, html);
        if (!parsed) return [];

        const entities: any[] = [];

        await extractLinkedInFromHTML(
          this.htmlParserService,
          html,
          parsed,
          entities
        );
        await extractCompanyFromHTML(this.htmlParserService, html, entities);

        const extractResult = await this.extractEntities({
          text: parsed.text,
          context: 'web_content',
        });

        if (extractResult.success && extractResult.data) {
          entities.push(...extractResult.data);
        }

        return entities;
      },
      { service: this.serviceName, operation: 'extractEntitiesFromHTML' }
    );
  }

  async processLinkedInProfile(
    html: string,
    options: { stageSuggestion?: boolean } = {}
  ): Promise<ServiceResult<ExtractedEntity[]>> {
    return safeExecute(
      async () => {
        if (!this.htmlParserService) {
          throw new Error('HTMLParserService not initialized');
        }

        const profileData = await parseLinkedInProfile(
          this.htmlParserService,
          html
        );
        const contactEntity = convertLinkedInToContact(
          profileData,
          profileData.profileUrl || ''
        );
        if (!contactEntity) {
          throw new Error('Failed to convert LinkedIn profile to contact');
        }

        if (options.stageSuggestion && this.suggestionService) {
          const suggestionIds = await this.stageAsSuggestions(
            [contactEntity],
            'linkedin_profile'
          );
          return { suggestionIds, staged: true };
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

  async processCompanyWebsite(
    html: string,
    options: { stageSuggestion?: boolean } = {}
  ): Promise<ServiceResult<ExtractedEntity[]>> {
    return safeExecute(
      async () => {
        if (!this.htmlParserService) {
          throw new Error('HTMLParserService not initialized');
        }

        const companyData = await parseCompanyWebsite(
          this.htmlParserService,
          html
        );
        const companyEntity = convertToCompanyEntity(companyData);
        if (!companyEntity) {
          throw new Error('Failed to convert company data');
        }

        if (options.stageSuggestion && this.suggestionService) {
          const suggestionIds = await this.stageAsSuggestions(
            [companyEntity],
            'company_website'
          );
          return { suggestionIds, staged: true };
        }

        return await this.entityService.createEntity(
          'Company',
          companyEntity.properties
        );
      },
      { service: this.serviceName, operation: 'processCompanyWebsite' }
    );
  }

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

      await this.relationshipService.createRelation({
        from: contactId,
        to: companyEntity.data!.id,
        type: 'works_at',
        properties: { title: exp.title, duration: exp.duration },
      });
    }
  }
}
