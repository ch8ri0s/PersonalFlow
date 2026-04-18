// SPDX-License-Identifier: EUPL-1.2
/**
 * ChatEnrichmentService - Enrich existing contacts via follow-up chat messages
 *
 * Parses field updates (title, email, phone, url) and company relation
 * proposals from natural language, then applies them via entity/relation facades.
 *
 * Part of Story 38-3: Multi-Turn Conversation + Enrichment
 */

import { randomUUID } from 'crypto';
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';

// -- Types --

export interface FieldUpdate {
  field: string; // snake_case: 'title', 'email', 'phone'
  current_value?: string;
  proposed_value: string;
}

export interface RelationProposal {
  relation_type: string; // e.g. 'works_at'
  target_entity_type: string;
  target_entity_name: string;
  target_entity_id?: string; // set if existing entity found
  action: 'create-relation' | 'update-relation';
}

export interface EnrichmentResult {
  enrichment_id: string;
  target_entity_id: string;
  target_entity_name?: string;
  updates: FieldUpdate[];
  relations: RelationProposal[];
}

// -- Extraction patterns --

/** Title/role patterns: "CEO of X", "is a VP", "works as PM" */
const TITLE_PATTERNS = [
  /\b(?:is|as)\s+(?:a|an|the)?\s*([A-Z][A-Za-z\s&/-]+?)(?:\s+(?:at|of|for)\s+)/i,
  /\b(?:CEO|CTO|CFO|COO|VP|SVP|EVP|Director|Manager|Engineer|Designer|Founder|Partner|Head|Lead|Principal)\b/i,
  /\btitle\s*(?:is|:)\s*(.+?)(?:\.|,|$)/i,
];

/** Company patterns: "at X", "of X", "for X", "works at X" */
const COMPANY_PATTERNS = [
  /\b(?:at|of|for|works?\s+(?:at|for))\s+([A-Z][A-Za-z0-9\s&.'-]+?)(?:\.|,|$)/i,
  /\bcompany\s*(?:is|:)\s*(.+?)(?:\.|,|$)/i,
];

/** Email pattern */
const EMAIL_PATTERN = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/;

/** Phone pattern */
const PHONE_PATTERN = /(\+?[\d\s()-]{7,})/;

/** URL pattern */
const URL_PATTERN = /(https?:\/\/[^\s,]+)/i;

// -- Dependency interfaces --

interface EntityService {
  getEntity(id: string): Promise<ServiceResult<any>>;
  updateEntity(
    id: string,
    updates: Record<string, any>
  ): Promise<ServiceResult<any>>;
}

interface RelationshipService {
  createRelation(params: {
    from: string;
    to: string;
    type: string;
    properties?: Record<string, any>;
  }): Promise<ServiceResult<any>>;
}

interface SearchService {
  semanticSearch(options: {
    query: string;
    entity_types?: string[];
    limit?: number;
  }): Promise<
    ServiceResult<
      Array<{
        entity_id?: string;
        id?: string;
        name?: string;
        score?: number;
      }>
    >
  >;
}

interface ChatEnrichmentDependencies {
  entityService: EntityService;
  relationshipService: RelationshipService;
  searchService: SearchService;
}

// -- Staged enrichments (in-memory, per process) --

const stagedEnrichments = new Map<string, EnrichmentResult>();

export function getStagedEnrichment(
  enrichmentId: string
): EnrichmentResult | undefined {
  return stagedEnrichments.get(enrichmentId);
}

/**
 * Clear a staged enrichment. P-20: the caller must prove ownership by
 * supplying the target entity id that was staged — without this, any
 * renderer context (or a leaked enrichmentId) can dismiss another user's
 * pending enrichment. Returns true if the staged enrichment was removed,
 * false if it was not found or the targetEntityId did not match.
 */
export function clearStagedEnrichment(
  enrichmentId: string,
  targetEntityId: string
): boolean {
  const staged = stagedEnrichments.get(enrichmentId);
  if (!staged) return false;
  if (staged.target_entity_id !== targetEntityId) return false;
  stagedEnrichments.delete(enrichmentId);
  return true;
}

// -- Service --

export class ChatEnrichmentService {
  private readonly entityService: EntityService;
  private readonly relationshipService: RelationshipService;
  private readonly searchService: SearchService;

  constructor(deps: ChatEnrichmentDependencies) {
    this.entityService = deps.entityService;
    this.relationshipService = deps.relationshipService;
    this.searchService = deps.searchService;
  }

  /**
   * Extract enrichment proposals from a follow-up message for a target entity.
   * Stages the result for later confirmation.
   */
  async extractEnrichment(
    message: string,
    targetEntityId: string
  ): Promise<ServiceResult<EnrichmentResult>> {
    try {
      const entityResult = await this.entityService.getEntity(targetEntityId);
      const currentEntity = entityResult.success ? entityResult.data : null;

      const updates = this.parseFieldUpdates(message, currentEntity);
      const relations = await this.parseRelationProposals(
        message,
        targetEntityId
      );

      const result: EnrichmentResult = {
        enrichment_id: randomUUID(),
        target_entity_id: targetEntityId,
        target_entity_name: currentEntity?.name,
        updates,
        relations,
      };

      // Only stage if there are actual proposals
      if (updates.length > 0 || relations.length > 0) {
        stagedEnrichments.set(result.enrichment_id, result);
      }

      return { success: true, data: result };
    } catch (error) {
      logger.error('ChatEnrichmentService: extractEnrichment failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Enrichment extraction failed',
      };
    }
  }

  /**
   * Parse field updates (title, email, phone, url) from a message.
   */
  private parseFieldUpdates(
    message: string,
    currentEntity: any
  ): FieldUpdate[] {
    const updates: FieldUpdate[] = [];
    const props = currentEntity?.properties ?? currentEntity ?? {};

    const title = this.extractTitle(message);
    if (title) {
      updates.push({
        field: 'title',
        current_value: props.title,
        proposed_value: title,
      });
    }

    const email = this.extractEmail(message);
    if (email) {
      updates.push({
        field: 'email',
        current_value: props.email,
        proposed_value: email,
      });
    }

    const phone = this.extractPhone(message);
    if (phone) {
      updates.push({
        field: 'phone',
        current_value: props.phone,
        proposed_value: phone,
      });
    }

    const url = this.extractUrl(message);
    if (url) {
      updates.push({
        field: 'url',
        current_value: props.url,
        proposed_value: url,
      });
    }

    return updates;
  }

  /**
   * Parse relation proposals (company works_at) from a message.
   */
  private async parseRelationProposals(
    message: string,
    targetEntityId: string
  ): Promise<RelationProposal[]> {
    const relations: RelationProposal[] = [];

    const companyName = this.extractCompany(message);
    if (companyName) {
      const proposal = await this.resolveCompanyRelation(
        companyName,
        targetEntityId
      );
      if (proposal) {
        relations.push(proposal);
      }
    }

    return relations;
  }

  /**
   * Apply a staged enrichment result: update entity fields and create relations.
   */
  async applyEnrichment(
    enrichmentId: string,
    targetEntityId: string
  ): Promise<ServiceResult<void>> {
    try {
      const enrichment = stagedEnrichments.get(enrichmentId);
      if (!enrichment) {
        return { success: false, error: 'Enrichment not found or expired' };
      }

      // P-3 confused-deputy guard. The caller supplies targetEntityId; it
      // MUST match the entity that was staged. Without this check, a
      // renderer bug (or malicious call) can apply enrichment updates —
      // titles, emails, phones — to an arbitrary other contact.
      if (enrichment.target_entity_id !== targetEntityId) {
        logger.warn('ChatEnrichmentService: targetEntityId mismatch', {
          enrichmentId,
          staged: enrichment.target_entity_id,
          supplied: targetEntityId,
        });
        return {
          success: false,
          error: 'targetEntityId does not match the staged enrichment',
        };
      }

      // Apply field updates
      if (enrichment.updates.length > 0) {
        const updateData: Record<string, any> = {};
        for (const update of enrichment.updates) {
          updateData[update.field] = update.proposed_value;
        }
        const updateResult = await this.entityService.updateEntity(
          targetEntityId,
          updateData
        );
        if (!updateResult.success) {
          logger.warn('ChatEnrichmentService: entity update failed', {
            error: updateResult.error,
          });
        }
      }

      // Apply relation proposals
      for (const rel of enrichment.relations) {
        const targetId = rel.target_entity_id;

        // Create the relation if we have a target_entity_id
        if (targetId) {
          await this.relationshipService.createRelation({
            from: targetEntityId,
            to: targetId,
            type: rel.relation_type,
          });
        }
      }

      // Clean up staged enrichment
      stagedEnrichments.delete(enrichmentId);

      return { success: true };
    } catch (error) {
      logger.error('ChatEnrichmentService: applyEnrichment failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to apply enrichment',
      };
    }
  }

  // -- Extraction helpers --

  extractTitle(message: string): string | null {
    // Check "title is X" first (most explicit)
    const titleIsMatch = TITLE_PATTERNS[2].exec(message);
    if (titleIsMatch) {
      return titleIsMatch[1].trim();
    }

    // Check for direct CEO/CTO etc.
    const directMatch = TITLE_PATTERNS[1].exec(message);
    if (directMatch) {
      return directMatch[0];
    }

    // Check "is a [title] at/of"
    const isAMatch = TITLE_PATTERNS[0].exec(message);
    if (isAMatch) {
      return isAMatch[1].trim();
    }

    return null;
  }

  extractCompany(message: string): string | null {
    for (const pattern of COMPANY_PATTERNS) {
      const match = pattern.exec(message);
      if (match) {
        return match[1].trim();
      }
    }
    return null;
  }

  extractEmail(message: string): string | null {
    const match = EMAIL_PATTERN.exec(message);
    return match ? match[1] : null;
  }

  extractPhone(message: string): string | null {
    const match = PHONE_PATTERN.exec(message);
    return match ? match[1].trim() : null;
  }

  extractUrl(message: string): string | null {
    const match = URL_PATTERN.exec(message);
    return match ? match[1] : null;
  }

  /**
   * Search for an existing company entity; propose works_at relation.
   */
  private async resolveCompanyRelation(
    companyName: string,
    _targetEntityId: string
  ): Promise<RelationProposal | null> {
    try {
      const searchResult = await this.searchService.semanticSearch({
        query: companyName,
        entity_types: ['Company'],
        limit: 1,
      });

      if (
        searchResult.success &&
        searchResult.data &&
        searchResult.data.length > 0
      ) {
        const hit = searchResult.data[0];
        const entityId = hit.entity_id ?? hit.id;
        return {
          relation_type: 'works_at',
          target_entity_type: 'Company',
          target_entity_name: hit.name ?? companyName,
          target_entity_id: entityId,
          action: 'create-relation',
        };
      }

      // No existing company found -- propose creation
      return {
        relation_type: 'works_at',
        target_entity_type: 'Company',
        target_entity_name: companyName,
        action: 'create-relation',
      };
    } catch (error) {
      logger.warn('ChatEnrichmentService: company search failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        relation_type: 'works_at',
        target_entity_type: 'Company',
        target_entity_name: companyName,
        action: 'create-relation',
      };
    }
  }
}
