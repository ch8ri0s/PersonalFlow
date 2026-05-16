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

import { randomUUID } from 'node:crypto';
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { LLMProviderRegistry } from '../../ai/LLMProviderRegistry';
import { tryEnhancedExtraction } from './ChatEnhancedExtraction';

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

/**
 * Proposed tag with resolution status (existing vs new)
 */
export interface TagProposal {
  name: string;
  action: 'apply-existing' | 'create-new';
  existing_entity_id?: string;
}

/**
 * Result of batch extraction from a chat message mentioning multiple contacts
 */
export interface BatchExtractionResult {
  contacts: ChatExtractionResult[];
  tags: TagProposal[];
  event_title?: string;
  event_date: string;
}

/** Minimum confidence score for a duplicate match to trigger 'link' action */
const DUPLICATE_CONFIDENCE_THRESHOLD = 0.8;

// Tag patterns are instantiated per-call inside parseAndMatchTags to
// avoid a shared /g regex lastIndex race — see Epic 38 review finding
// #23.

/** Pattern to detect event context: "at X dinner/event/meeting/conference" */
const EVENT_PATTERN =
  /\bat\s+(?:the\s+)?(.+?)\s+(dinner|event|meeting|conference|lunch|breakfast|party|summit|retreat|gala|reception|networking)/i;

// Bare-name fallback helpers live in ./ChatExtractionFallbacks.
import { applyBareNameFallback } from './ChatExtractionFallbacks';
import type { ExtractedEntityCompat } from './ChatExtractionService.types';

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

interface EntityService {
  getByType(
    type: string,
    options?: { limit?: number }
  ): Promise<ServiceResult<ExistingTagEntity[]>>;
}

interface SemanticSearchHit {
  entity_id?: string;
  id?: string;
  score?: number;
  confidence?: number;
  properties?: Record<string, any>;
}

interface ExistingTagEntity {
  id: string;
  name: string;
  properties?: Record<string, any>;
}

interface ChatExtractionDependencies {
  intelligenceService: IntelligenceService;
  searchService: SearchService;
  entityService?: EntityService;
  llmRegistry?: LLMProviderRegistry;
}

export class ChatExtractionService {
  private readonly intelligenceService: IntelligenceService;
  private readonly searchService: SearchService;
  private readonly entityService?: EntityService;
  private readonly llmRegistry?: LLMProviderRegistry;

  constructor(dependencies: ChatExtractionDependencies) {
    this.intelligenceService = dependencies.intelligenceService;
    this.searchService = dependencies.searchService;
    this.entityService = dependencies.entityService;
    this.llmRegistry = dependencies.llmRegistry;
  }

  /**
   * Run the LLM-enhanced or heuristic extractor and return the result
   * in a normalised ServiceResult shape. Extracted to keep
   * extractFromMessage's complexity below the project cap.
   */
  private async runExtraction(
    message: string
  ): Promise<ServiceResult<ExtractedEntityCompat[]>> {
    const enhanced = await tryEnhancedExtraction(
      message,
      ['Contact', 'Company', 'Email', 'Phone'],
      this.llmRegistry
    );
    if (enhanced && enhanced.length > 0) {
      return { success: true, data: enhanced };
    }
    return this.intelligenceService.extractEntities({
      text: message,
      entity_types: ['Contact', 'Company', 'Email', 'Phone'],
    });
  }

  /**
   * Extract structured KG action from a free-form chat message.
   */
  async extractFromMessage(
    message: string
  ): Promise<ServiceResult<ChatExtractionResult>> {
    try {
      const extractionResult = await this.runExtraction(message);

      // P-10: distinguish a real extraction failure (LLM unavailable,
      // timeout, schema-parse error) from "the user gave us too little
      // info to act on". Failures must surface as `success: false` so
      // the UI can show an error state; empty extraction is a normal
      // clarify path.
      if (!extractionResult.success) {
        logger.warn('ChatExtractionService: extraction failed', {
          error: extractionResult.error,
        });
        return {
          success: false,
          error: extractionResult.error || 'Extraction failed',
        };
      }

      const entities = applyBareNameFallback(
        message,
        extractionResult.data ?? []
      );

      // Still no entities — ask for clarification (successful run,
      // just insufficient signal in the message).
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

      if (duplicateResult.status === 'error') {
        // Don't silently degrade to "create new" — a transient search
        // outage must not cause duplicate Contact entities. Surface
        // the failure so the caller can retry or warn the user.
        logger.warn('ChatExtractionService: duplicate check failed', {
          error: duplicateResult.error,
        });
        return {
          success: false,
          error: `Duplicate check failed: ${duplicateResult.error}`,
        };
      }

      if (duplicateResult.status === 'match') {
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
   *
   * Returns one of three outcomes so the caller can distinguish:
   * - `{ status: 'match', entity_id }`: high-confidence duplicate found
   * - `{ status: 'none' }`: no hit above the threshold
   * - `{ status: 'error', error }`: semantic search failed or threw
   *
   * The review flagged the previous `null | match` shape as HIGH risk
   * because it coerced "search backend unavailable" into "no duplicate",
   * silently allowing duplicate Contact entities to be created during a
   * transient semantic-search outage.
   */
  private async checkForDuplicates(
    query: string
  ): Promise<
    | { status: 'match'; entity_id: string }
    | { status: 'none' }
    | { status: 'error'; error: string }
  > {
    try {
      const searchResult = await this.searchService.semanticSearch({
        query,
        entity_types: ['Contact'],
        limit: 1,
      });

      if (!searchResult.success) {
        return {
          status: 'error',
          error: searchResult.error ?? 'semantic search returned unsuccessful',
        };
      }

      const hits = searchResult.data ?? [];
      if (hits.length === 0) {
        return { status: 'none' };
      }

      const topHit = hits[0];
      // Epic 38 review finding #24: different semantic-search backends
      // populate `.score` (cosine similarity in [0, 1]) and `.confidence`
      // (legacy field from heuristic backends). Falling through from
      // one to the other conflates incompatible scales — a BM25-ish
      // `confidence` of 0.85 means something different than a cosine
      // `score` of 0.85.  We pick `.score` as the single source of
      // truth, treat a missing score as "don't dedup" (safer to create
      // than to incorrectly link), and log when a hit is skipped for
      // having no score.
      const score = topHit.score;
      if (typeof score !== 'number') {
        logger.debug(
          'ChatExtractionService: semantic hit has no score — skipping dedup',
          {
            entity_id: topHit.entity_id ?? topHit.id,
          }
        );
        return { status: 'none' };
      }

      if (score >= DUPLICATE_CONFIDENCE_THRESHOLD) {
        const entityId = topHit.entity_id ?? topHit.id;
        if (entityId) {
          return { status: 'match', entity_id: entityId };
        }
      }

      return { status: 'none' };
    } catch (error) {
      return {
        status: 'error',
        error: error instanceof Error ? error.message : String(error),
      };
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

  /**
   * Extract multiple contacts, tags, and event context from a single chat message.
   * Used for batch messages like "Met Sarah and Tom at YC dinner #investor".
   */
  async extractBatchFromMessage(
    message: string
  ): Promise<ServiceResult<BatchExtractionResult>> {
    try {
      // Step 0 (Story 38-4): Try enhanced extraction via LLM registry
      const enhancedEntities = await tryEnhancedExtraction(
        message,
        ['Contact', 'Company', 'Email', 'Phone'],
        this.llmRegistry
      );

      // Step 1: Extract entities from the message (or use enhanced results)
      let extractionResult;
      if (enhancedEntities && enhancedEntities.length > 0) {
        extractionResult = { success: true, data: enhancedEntities };
      } else {
        extractionResult = await this.intelligenceService.extractEntities({
          text: message,
          entity_types: ['Contact', 'Company', 'Email', 'Phone'],
        });
      }

      if (!extractionResult.success || !extractionResult.data) {
        return {
          success: true,
          data: {
            contacts: [],
            tags: [],
            event_date: new Date().toISOString().slice(0, 10),
          },
        };
      }

      const entities = extractionResult.data;

      // Step 2: Group entities by contact — each Contact entity gets its own result
      const contacts = await this.buildBatchContacts(entities);

      // Step 3: Parse tags from the message
      const tags = await this.parseAndMatchTags(message);

      // Step 4: Parse event context
      const eventTitle = this.parseEventTitle(message);
      const eventDate = new Date().toISOString().slice(0, 10);

      return {
        success: true,
        data: {
          contacts,
          tags,
          event_title: eventTitle,
          event_date: eventDate,
        },
      };
    } catch (error) {
      logger.error('ChatExtractionService: batch extraction failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Batch extraction failed unexpectedly',
      };
    }
  }

  /**
   * Build individual ChatExtractionResult entries from extracted entities.
   * Each Contact entity becomes a separate result, with duplicate checking.
   */
  private buildBatchFieldsForContact(
    contactEntity: ExtractedEntityCompat,
    sharedEntities: {
      contactEntities: ExtractedEntityCompat[];
      emailEntities: ExtractedEntityCompat[];
      phoneEntities: ExtractedEntityCompat[];
      companyEntities: ExtractedEntityCompat[];
    }
  ): ExtractedField {
    const fields: ExtractedField = {
      first_name: contactEntity.properties.first_name || undefined,
      last_name: contactEntity.properties.last_name || undefined,
      title:
        contactEntity.properties.title ||
        contactEntity.properties.job_title ||
        undefined,
      company:
        contactEntity.properties.company ||
        contactEntity.properties.company_name ||
        undefined,
    };

    // Assign shared email/phone/company only when there's exactly one
    // contact — otherwise ambiguous fan-out could misattribute.
    if (sharedEntities.contactEntities.length === 1) {
      this.applyEmailField(fields, sharedEntities.emailEntities);
      this.applyPhoneField(fields, sharedEntities.phoneEntities);
      if (!fields.company) {
        this.applyCompanyFromEntities(fields, sharedEntities.companyEntities);
      }
    }

    return fields;
  }

  private async buildBatchContacts(
    entities: ExtractedEntityCompat[]
  ): Promise<ChatExtractionResult[]> {
    const contactEntities = entities.filter((e) => e.type === 'Contact');
    const emailEntities = entities.filter((e) => e.type === 'Email');
    const phoneEntities = entities.filter((e) => e.type === 'Phone');
    const companyEntities = entities.filter((e) => e.type === 'Company');

    if (contactEntities.length === 0) return [];

    const shared = {
      contactEntities,
      emailEntities,
      phoneEntities,
      companyEntities,
    };
    const results: ChatExtractionResult[] = [];

    for (const contactEntity of contactEntities) {
      const fields = this.buildBatchFieldsForContact(contactEntity, shared);

      if (!fields.first_name && !fields.last_name && !fields.email) {
        continue;
      }

      // Fail the whole batch on search error so we don't half-link,
      // half-create during a semantic-search outage. The outer
      // extractBatchFromMessage catches and returns success:false.
      const searchQuery = this.buildSearchQuery(fields);
      const duplicateResult = await this.checkForDuplicates(searchQuery);

      if (duplicateResult.status === 'error') {
        throw new Error(`Duplicate check failed: ${duplicateResult.error}`);
      }

      results.push(
        duplicateResult.status === 'match'
          ? {
              action: 'link',
              fields,
              existing_entity_id: duplicateResult.entity_id,
              suggestion_id: randomUUID(),
            }
          : { action: 'create', fields, suggestion_id: randomUUID() }
      );
    }

    return results;
  }

  /**
   * Apply company from entity list when no company is set on fields.
   */
  private applyCompanyFromEntities(
    fields: ExtractedField,
    companyEntities: ExtractedEntityCompat[]
  ): void {
    if (companyEntities.length === 0) return;
    const first = companyEntities[0];
    fields.company = first.properties.company_name || first.name || undefined;
  }

  /**
   * Parse tag names from the message (hashtags and "tag them/as" patterns).
   * Match against existing Tag entities case-insensitively.
   */
  async parseAndMatchTags(message: string): Promise<TagProposal[]> {
    const rawTags = new Set<string>();

    // Epic 38 review finding #23: use String.matchAll with per-call
    // regex instances instead of the shared module-level /g patterns.
    // Previously two concurrent invocations could stomp each other's
    // `lastIndex` between the reset and the .exec loop, producing
    // missed or duplicated tags.
    const hashtagRe = /#([a-zA-Z][\w-]*)/g;
    for (const match of message.matchAll(hashtagRe)) {
      rawTags.add(match[1]);
    }

    const tagPhraseRe = /\btag\s+(?:them|him|her|it|as|with)\s+(.+?)(?:\.|$)/gi;
    for (const match of message.matchAll(tagPhraseRe)) {
      const captured = match[1];
      // Split on commas/ampersands, then further split hashtag-style items on whitespace
      const tagList = captured
        .split(/[,&]+/)
        .flatMap((part) => {
          const trimmed = part.trim();
          if (trimmed.includes('#')) {
            return trimmed.split(/\s*#/).filter(Boolean);
          }
          return [trimmed.replace(/^#/, '')];
        })
        .filter(Boolean);
      for (const t of tagList) {
        rawTags.add(t);
      }
    }

    if (rawTags.size === 0) {
      return [];
    }

    // Fetch existing tags to match against
    const existingTags = await this.fetchExistingTags();
    const existingTagMap = new Map<string, ExistingTagEntity>();
    for (const tag of existingTags) {
      existingTagMap.set(tag.name.toLowerCase(), tag);
    }

    const proposals: TagProposal[] = [];
    for (const name of rawTags) {
      const existing = existingTagMap.get(name.toLowerCase());
      if (existing) {
        proposals.push({
          name: existing.name,
          action: 'apply-existing',
          existing_entity_id: existing.id,
        });
      } else {
        proposals.push({
          name,
          action: 'create-new',
        });
      }
    }

    return proposals;
  }

  /**
   * Fetch existing Tag entities from the entity service.
   */
  private async fetchExistingTags(): Promise<ExistingTagEntity[]> {
    if (!this.entityService) {
      return [];
    }
    try {
      const result = await this.entityService.getByType('Tag', { limit: 200 });
      if (result.success && result.data) {
        return result.data;
      }
      return [];
    } catch (error) {
      logger.warn('ChatExtractionService: failed to fetch existing tags', {
        error: error instanceof Error ? error.message : String(error),
      });
      return [];
    }
  }

  /**
   * Parse event title from message using known patterns.
   * Returns undefined if no event context is detected.
   */
  parseEventTitle(message: string): string | undefined {
    const match = EVENT_PATTERN.exec(message);
    if (match) {
      const eventName = match[1].trim();
      const eventType = match[2];
      return `${eventName} ${eventType}`;
    }
    return undefined;
  }
}
