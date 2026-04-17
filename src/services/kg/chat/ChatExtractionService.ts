// SPDX-License-Identifier: EUPL-1.2
/**
 * ChatExtractionService - Extracts structured KG actions from natural language chat messages
 *
 * Delegates to IntelligenceServiceFacade.extractEntities() for entity extraction,
 * then checks for duplicates via SearchServiceFacade.semanticSearch().
 * Returns a ChatExtractionResult with action (create/link/clarify), extracted fields,
 * and optional existing entity reference.
 *
 * Part of Story 38-1: Extraction Engine + Fast Confirmation
 */

import { randomUUID } from 'crypto';
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';

/**
 * Extracted fields from a chat message (snake_case for backend)
 */
export interface ExtractedField {
  first_name?: string;
  last_name?: string;
  title?: string;
  company?: string;
  email?: string;
  phone?: string;
}

/**
 * Result of extracting structured data from a chat message
 */
export interface ChatExtractionResult {
  action: 'create' | 'link' | 'clarify';
  fields: ExtractedField;
  existing_entity_id?: string;
  suggestion_id?: string;
  clarification_prompt?: string;
}

/** Minimum confidence score for a duplicate match to trigger 'link' action */
const DUPLICATE_CONFIDENCE_THRESHOLD = 0.8;

/**
 * Dependency interfaces — typed minimally to avoid coupling to concrete facades
 */
interface IntelligenceService {
  extractEntities(options: {
    text: string;
    entity_types?: string[];
  }): Promise<ServiceResult<ExtractedEntityCompat[]>>;
}

interface SearchService {
  semanticSearch(options: {
    query: string;
    entity_types?: string[];
    limit?: number;
  }): Promise<ServiceResult<SemanticSearchHit[]>>;
}

interface ExtractedEntityCompat {
  type: string;
  name: string;
  properties: Record<string, any>;
  confidence: number;
  source_text?: string;
}

interface SemanticSearchHit {
  entity_id?: string;
  id?: string;
  score?: number;
  confidence?: number;
  properties?: Record<string, any>;
}

interface ChatExtractionDependencies {
  intelligenceService: IntelligenceService;
  searchService: SearchService;
}

export class ChatExtractionService {
  private readonly intelligenceService: IntelligenceService;
  private readonly searchService: SearchService;

  constructor(dependencies: ChatExtractionDependencies) {
    this.intelligenceService = dependencies.intelligenceService;
    this.searchService = dependencies.searchService;
  }

  /**
   * Extract structured KG action from a free-form chat message.
   */
  async extractFromMessage(
    message: string
  ): Promise<ServiceResult<ChatExtractionResult>> {
    try {
      // Step 1: Use intelligence service to extract entities from the message
      const extractionResult = await this.intelligenceService.extractEntities({
        text: message,
        entity_types: ['Contact', 'Company', 'Email', 'Phone'],
      });

      if (!extractionResult.success || !extractionResult.data) {
        logger.warn('ChatExtractionService: extraction failed or empty', {
          error: extractionResult.error,
        });
        return {
          success: true,
          data: this.buildClarifyResult(message),
        };
      }

      const entities = extractionResult.data;

      // No entities extracted — ask for clarification
      if (entities.length === 0) {
        return {
          success: true,
          data: this.buildClarifyResult(message),
        };
      }

      // Step 2: Build fields from the best Contact entity (or first entity)
      const fields = this.buildFieldsFromEntities(entities);

      // If we don't have at least a name, ask for clarification
      if (!fields.first_name && !fields.last_name && !fields.email) {
        return {
          success: true,
          data: this.buildClarifyResult(message),
        };
      }

      // Step 3: Check for duplicates via semantic search
      const searchQuery = this.buildSearchQuery(fields);
      const duplicateResult = await this.checkForDuplicates(searchQuery);

      if (duplicateResult) {
        return {
          success: true,
          data: {
            action: 'link',
            fields,
            existing_entity_id: duplicateResult.entity_id,
            suggestion_id: randomUUID(),
          },
        };
      }

      // Step 4: No duplicate — propose creation
      return {
        success: true,
        data: {
          action: 'create',
          fields,
          suggestion_id: randomUUID(),
        },
      };
    } catch (error) {
      logger.error('ChatExtractionService: unexpected error', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Chat extraction failed unexpectedly',
      };
    }
  }

  /**
   * Build ExtractedField from the list of extracted entities.
   * Prioritizes Contact entities, then merges Email/Phone/Company data.
   */
  private buildFieldsFromEntities(
    entities: ExtractedEntityCompat[]
  ): ExtractedField {
    const fields: ExtractedField = {};

    this.applyContactFields(fields, entities);
    this.applyEmailField(fields, entities);
    this.applyPhoneField(fields, entities);
    this.applyCompanyField(fields, entities);

    return fields;
  }

  private applyContactFields(
    fields: ExtractedField,
    entities: ExtractedEntityCompat[]
  ): void {
    const contactEntity = entities.find((e) => e.type === 'Contact');
    if (!contactEntity) return;

    fields.first_name = contactEntity.properties.first_name || undefined;
    fields.last_name = contactEntity.properties.last_name || undefined;
    fields.title =
      contactEntity.properties.title ||
      contactEntity.properties.job_title ||
      undefined;
    fields.company =
      contactEntity.properties.company ||
      contactEntity.properties.company_name ||
      undefined;
  }

  private applyEmailField(
    fields: ExtractedField,
    entities: ExtractedEntityCompat[]
  ): void {
    const emailEntity = entities.find((e) => e.type === 'Email');
    if (!emailEntity) return;
    fields.email =
      emailEntity.properties.address || emailEntity.name || undefined;
  }

  private applyPhoneField(
    fields: ExtractedField,
    entities: ExtractedEntityCompat[]
  ): void {
    const phoneEntity = entities.find((e) => e.type === 'Phone');
    if (!phoneEntity) return;
    fields.phone =
      phoneEntity.properties.number || phoneEntity.name || undefined;
  }

  private applyCompanyField(
    fields: ExtractedField,
    entities: ExtractedEntityCompat[]
  ): void {
    if (fields.company) return;
    const companyEntity = entities.find((e) => e.type === 'Company');
    if (!companyEntity) return;
    fields.company =
      companyEntity.properties.company_name || companyEntity.name || undefined;
  }

  /**
   * Build a search query string from extracted fields for duplicate lookup.
   */
  private buildSearchQuery(fields: ExtractedField): string {
    const parts: string[] = [];
    if (fields.first_name) parts.push(fields.first_name);
    if (fields.last_name) parts.push(fields.last_name);
    if (fields.email) parts.push(fields.email);
    if (fields.company) parts.push(fields.company);
    return parts.join(' ');
  }

  /**
   * Check for duplicate entities using semantic search.
   * Returns the matching entity info if confidence > threshold, or null.
   */
  private async checkForDuplicates(
    query: string
  ): Promise<{ entity_id: string } | null> {
    try {
      const searchResult = await this.searchService.semanticSearch({
        query,
        entity_types: ['Contact'],
        limit: 1,
      });

      if (!searchResult.success || !searchResult.data) {
        return null;
      }

      const hits = searchResult.data;
      if (hits.length === 0) {
        return null;
      }

      const topHit = hits[0];
      const score = topHit.score ?? topHit.confidence ?? 0;

      if (score >= DUPLICATE_CONFIDENCE_THRESHOLD) {
        const entityId = topHit.entity_id ?? topHit.id;
        if (entityId) {
          return { entity_id: entityId };
        }
      }

      return null;
    } catch (error) {
      logger.warn('ChatExtractionService: duplicate check failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  /**
   * Build a clarify result when extraction cannot produce actionable data.
   */
  private buildClarifyResult(_originalMessage: string): ChatExtractionResult {
    return {
      action: 'clarify',
      fields: {},
      clarification_prompt:
        'I could not extract enough information. Please include a name, email, or company.',
    };
  }
}
