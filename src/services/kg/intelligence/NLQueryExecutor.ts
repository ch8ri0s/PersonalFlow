// SPDX-License-Identifier: EUPL-1.2
/**
 * NL Query Plan Executor (Story 29.3)
 *
 * Routes validated KGQueryPlan objects to existing facade methods.
 * NEVER concatenates LLM-generated strings into SQL — all values pass as parameters
 * to SearchServiceFacade / RelationshipServiceFacade which use prepared statements.
 *
 * Defense-in-depth: even after Zod validation, the executor defensively re-checks
 * query_type, entity_types, and filters.relation_type against exported allow-lists.
 */

import { logger } from '../../../utils/logger';
import type { SearchService } from '../SearchService.types';
import type { RelationshipService } from '../RelationshipService.types';
import type { EntityType } from '../EntityService.types';
import {
  ALLOWED_QUERY_TYPES,
  ALLOWED_ENTITY_TYPES,
  ALLOWED_RELATION_TYPES,
  NL_QUERY_ERRORS,
  type KGQueryPlan,
  type NLQueryResult,
  type NLQueryResultItem,
} from './nl-query-types';

/** Query execution timeout in milliseconds (inherits SearchServiceFacade's 3s pattern) */
const QUERY_TIMEOUT_MS = 3000;

/** Max seed entities for graph traversal */
const MAX_GRAPH_SEEDS = 5;

/** Max company matches for relation queries */
const MAX_COMPANY_MATCHES = 3;

/**
 * Result limit of a phone/email lookup (contacts only): the same as the
 * contacts table's `kg:search:contacts` call, so a lookup returns the same
 * contacts as the table's search box.
 */
const LOOKUP_MATCH_LIMIT = 50;

/**
 * Result limit of an `fts` plan: `fullTextSearch`'s default, so the
 * in-memory post-processing filters see as many rows as before Story 91.5.
 */
const FTS_PLAN_MATCH_LIMIT = 100;

/** Entity shape returned by traverseRelations (batchGetEntities + rowToEntity) */
interface TraversedEntity {
  id: string;
  type: string;
  name: string | null;
  properties: Record<string, unknown>;
  last_interaction_at?: string;
}

export class NLQueryExecutor {
  constructor(
    private readonly searchService: SearchService,
    private readonly relationshipService: RelationshipService
  ) {}

  /**
   * Execute a validated KGQueryPlan against the Knowledge Graph.
   *
   * @throws Error with NL_QUERY_ERRORS.PLAN_INVALID if defensive checks fail
   * @throws Error with NL_QUERY_ERRORS.TIMEOUT if execution exceeds 3 seconds
   */
  async execute(plan: KGQueryPlan): Promise<NLQueryResult> {
    // Defensive re-check: verify all enum values against allow-lists
    this.validatePlanDefensively(plan);

    const entityTypes = plan.entity_types as EntityType[];

    // Route based on query_type
    let items: NLQueryResultItem[];
    switch (plan.query_type) {
      case 'fts':
        items = await this.executeFTS(plan, entityTypes);
        break;
      case 'semantic':
        items = await this.executeSemantic(plan, entityTypes);
        break;
      case 'graph':
        items = await this.executeGraph(plan);
        break;
      default:
        // Should never reach here after Zod + defensive check
        throw new Error(NL_QUERY_ERRORS.PLAN_INVALID);
    }

    // Apply post-processing filters (in-memory, NOT via SQL)
    const filtered = this.applyPostProcessingFilters(items, plan);

    return {
      results: filtered,
      query_plan: plan,
      answered_by: 'plan',
      total: filtered.length,
    };
  }

  /**
   * Story 91.5: answer a phone or email lookup with the contacts matcher
   * (`searchContacts`, Story 90.4) — no plan, no model.
   */
  async executeLookup(term: string): Promise<NLQueryResult> {
    const items = await this.searchContacts(
      term,
      ['Contact'],
      LOOKUP_MATCH_LIMIT
    );
    return {
      results: items,
      query_plan: null,
      answered_by: 'lookup',
      total: items.length,
    };
  }

  /**
   * Defensive re-check of plan values against allow-lists.
   * Runs AFTER Zod validation as a second defense layer.
   */
  private validatePlanDefensively(plan: KGQueryPlan): void {
    if (!(ALLOWED_QUERY_TYPES as readonly string[]).includes(plan.query_type)) {
      logger.error('[NLQueryExecutor] Invalid query_type bypassed Zod', {
        query_type: plan.query_type,
      });
      throw new Error(NL_QUERY_ERRORS.PLAN_INVALID);
    }

    for (const entityType of plan.entity_types) {
      if (!(ALLOWED_ENTITY_TYPES as readonly string[]).includes(entityType)) {
        logger.error('[NLQueryExecutor] Invalid entity_type bypassed Zod', {
          entity_type: entityType,
        });
        throw new Error(NL_QUERY_ERRORS.PLAN_INVALID);
      }
    }

    if (plan.filters?.relation_type) {
      if (
        !(ALLOWED_RELATION_TYPES as readonly string[]).includes(
          plan.filters.relation_type
        )
      ) {
        logger.error('[NLQueryExecutor] Invalid relation_type bypassed Zod', {
          relation_type: plan.filters.relation_type,
        });
        throw new Error(NL_QUERY_ERRORS.PLAN_INVALID);
      }
    }
  }

  /**
   * Keyword search through the contacts matcher (Story 91.5): the same text
   * leg ∪ phone leg as the contacts search box, so a name the model plans as
   * `fts` returns what deterministic search returns.
   */
  private async executeFTS(
    plan: KGQueryPlan,
    entityTypes: EntityType[]
  ): Promise<NLQueryResultItem[]> {
    return this.searchContacts(
      plan.search_terms.join(' '),
      entityTypes,
      FTS_PLAN_MATCH_LIMIT
    );
  }

  /** `searchService.searchContacts` mapped to result items. */
  private async searchContacts(
    query: string,
    entityTypes: EntityType[],
    limit: number
  ): Promise<NLQueryResultItem[]> {
    const result = await this.withTimeout(
      this.searchService.searchContacts(query, {
        entity_types: entityTypes,
        limit,
      })
    );

    if (!result.success || !result.data) {
      return [];
    }

    return result.data.map((item) => ({
      entity_id: item.entity.id,
      name: item.entity.name || 'Unknown',
      entity_type: item.entity.type as NLQueryResultItem['entity_type'],
      properties: item.entity.properties || {},
      score: item.score,
      last_interaction_at: item.entity.last_interaction_at,
    }));
  }

  /**
   * Semantic search via SearchServiceFacade.semanticSearch.
   */
  private async executeSemantic(
    plan: KGQueryPlan,
    entityTypes: EntityType[]
  ): Promise<NLQueryResultItem[]> {
    const searchTerms = plan.search_terms.join(' ');

    const result = await this.withTimeout(
      this.searchService.semanticSearch({
        query: searchTerms,
        entity_types: entityTypes,
      })
    );

    if (!result.success || !result.data) {
      return [];
    }

    return result.data.map((item) => ({
      entity_id: item.entity.id,
      name: item.entity.name || 'Unknown',
      entity_type: item.entity.type as NLQueryResultItem['entity_type'],
      properties: item.entity.properties || {},
      score: item.similarity ?? item.score,
      last_interaction_at: item.entity.last_interaction_at,
    }));
  }

  /**
   * Graph traversal via RelationshipServiceFacade.
   *
   * For "Who works at Google?" type queries:
   * 1. Find the company entity by name (FTS)
   * 2. Get connected contacts via the specified relation type
   *
   * Note: traverseRelations returns Entity objects (from batchGetEntities),
   * NOT Relation objects. Each returned entity is already the connected entity.
   */
  private async executeGraph(plan: KGQueryPlan): Promise<NLQueryResultItem[]> {
    // If we have a company_name filter, find the company first, then traverse
    if (plan.filters?.company_name) {
      return this.executeCompanyRelationQuery(plan);
    }

    // Generic graph traversal with search terms
    const searchTerms = plan.search_terms.join(' ');
    if (!searchTerms) {
      return [];
    }

    // Find seed entities via FTS, then traverse their relations
    const ftsResult = await this.withTimeout(
      this.searchService.fullTextSearch(
        searchTerms,
        plan.entity_types as EntityType[]
      )
    );

    if (!ftsResult.success || !ftsResult.data || ftsResult.data.length === 0) {
      return [];
    }

    return this.traverseAndCollect(
      ftsResult.data.slice(0, MAX_GRAPH_SEEDS).map((item) => item.entity.id),
      plan.filters?.relation_type,
      'both'
    );
  }

  /**
   * Execute a relationship query filtered by company name.
   */
  private async executeCompanyRelationQuery(
    plan: KGQueryPlan
  ): Promise<NLQueryResultItem[]> {
    const companyName = plan.filters!.company_name!;

    const companyResult = await this.withTimeout(
      this.searchService.fullTextSearch(companyName, [
        'Company',
      ] as EntityType[])
    );

    if (
      !companyResult.success ||
      !companyResult.data ||
      companyResult.data.length === 0
    ) {
      return [];
    }

    return this.traverseAndCollect(
      companyResult.data
        .slice(0, MAX_COMPANY_MATCHES)
        .map((item) => item.entity.id),
      plan.filters?.relation_type || 'works_at',
      'incoming'
    );
  }

  /**
   * Traverse relations from a set of seed entities and collect unique results.
   * traverseRelations returns Entity objects directly (not Relation records).
   * Wrapped in an aggregate timeout so sequential traversals don't exceed the query budget.
   */
  private async traverseAndCollect(
    seedIds: string[],
    relationType: string | undefined,
    direction: 'incoming' | 'outgoing' | 'both'
  ): Promise<NLQueryResultItem[]> {
    return this.withTimeout(
      this.traverseAndCollectInner(seedIds, relationType, direction)
    );
  }

  private async traverseAndCollectInner(
    seedIds: string[],
    relationType: string | undefined,
    direction: 'incoming' | 'outgoing' | 'both'
  ): Promise<NLQueryResultItem[]> {
    const seenIds = new Set<string>();
    const items: NLQueryResultItem[] = [];

    for (const seedId of seedIds) {
      const entities = await this.getTraversedEntities(
        seedId,
        relationType,
        direction
      );
      for (const entity of entities) {
        if (!seenIds.has(entity.id)) {
          seenIds.add(entity.id);
          items.push({
            entity_id: entity.id,
            name: entity.name || 'Unknown',
            entity_type:
              (entity.type as NLQueryResultItem['entity_type']) || 'Contact',
            properties: entity.properties || {},
            last_interaction_at: entity.last_interaction_at,
          });
        }
      }
    }

    return items;
  }

  /**
   * Fetch connected entities for a single seed via traverseRelations.
   * Returns Entity objects (id, type, name, properties) — not Relation records.
   */
  private async getTraversedEntities(
    seedId: string,
    relationType: string | undefined,
    direction: 'incoming' | 'outgoing' | 'both'
  ): Promise<TraversedEntity[]> {
    const result = await this.relationshipService.traverseRelations(
      seedId,
      1,
      relationType,
      direction
    );
    return result.success && result.data ? result.data : [];
  }

  /**
   * Apply post-processing filters in-memory.
   * These filters are NOT pushed to SQL because they require data
   * that isn't directly supported by the facade search methods.
   */
  private applyPostProcessingFilters(
    items: NLQueryResultItem[],
    plan: KGQueryPlan
  ): NLQueryResultItem[] {
    let filtered = items;

    // Filter by last_interaction_before_days (in-memory). Story 89.5: reads
    // `entities.last_interaction_at` ("Last contacted", recorded sources
    // only), carried on each item — `properties.last_interaction_date` was
    // never written, so the filter used to return nothing.
    if (plan.filters?.last_interaction_before_days) {
      const cutoffDate = new Date();
      cutoffDate.setDate(
        cutoffDate.getDate() - plan.filters.last_interaction_before_days
      );

      filtered = filtered.filter((item) => {
        const lastInteraction = item.last_interaction_at;
        if (!lastInteraction) return false; // Exclude entities with no interaction data
        const interactionTime = new Date(lastInteraction).getTime();
        if (Number.isNaN(interactionTime)) return false; // Exclude malformed dates
        return interactionTime < cutoffDate.getTime();
      });
    }

    return filtered;
  }

  /**
   * Wrap a promise with a timeout.
   * Inherits SearchServiceFacade's 3-second timeout pattern.
   * Cleans up the timer on success to prevent leaks.
   */
  private withTimeout<T>(promise: Promise<T>): Promise<T> {
    let timeoutId: ReturnType<typeof setTimeout>;
    return Promise.race([
      promise.finally(() => clearTimeout(timeoutId)),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error(NL_QUERY_ERRORS.TIMEOUT)),
          QUERY_TIMEOUT_MS
        );
      }),
    ]);
  }
}
