// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared compat shapes used across ChatExtractionService and its
 * sibling helper modules. Kept in a tiny standalone file so the
 * helpers can import them without dragging in the whole service.
 */

/** Minimal entity record returned by IntelligenceService.extractEntities.
 *
 * `properties` is `Record<string, any>` rather than `unknown` to mirror
 * the looser shape produced by both the LLM and heuristic extractors —
 * narrowing it would force every consumer to add type guards for fields
 * the upstream contract has always treated as best-effort.
 */
export interface ExtractedEntityCompat {
  type: string;
  name: string;
  properties: Record<string, any>;
  confidence: number;
  source_text?: string;
}

/** Minimal ServiceResult mirror so this file stays dependency-free. */
interface ChatServiceResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

/** Narrow view of IntelligenceServiceFacade used by chat extraction. */
export interface ChatIntelligenceService {
  extractEntities(options: {
    text: string;
    entity_types?: string[];
  }): Promise<ChatServiceResult<ExtractedEntityCompat[]>>;
}

/** Mirrors `SearchResult` from SemanticSearchService (entity + score). */
export interface DuplicateSearchHit {
  entity: { id: string; name?: string };
  score?: number;
  similarity?: number;
}

/**
 * Narrow view of SearchServiceFacade used by chat extraction.
 *
 * Mirrors `SearchServiceFacade.findDuplicates` (DuplicateSearchService).
 * Epic 38 close-out: the previous `semanticSearch` call could never
 * return a hit against the real facade — it omitted `use_embeddings`
 * (vector path disabled → always `[]`) and read `topHit.entity_id`
 * where the real `SearchResult` shape is `{ entity, score, similarity }`.
 * `findDuplicates` is the correct surface: it resolves email matches
 * through `has_email` relations and falls back to fuzzy contact-name
 * matching when no vector service is configured.
 */
export interface ChatSearchService {
  findDuplicates(options: {
    entity_type: string;
    properties: Record<string, unknown>;
    similarity_threshold?: number;
    max_results?: number;
  }): Promise<ChatServiceResult<DuplicateSearchHit[]>>;
}

/**
 * Narrow view of EntityServiceFacade used by chat extraction.
 *
 * Mirrors `EntityServiceFacade.queryEntities`. The previous `getByType`
 * call targeted a method that does not exist on the facade — the
 * TypeError was swallowed and every tag was proposed as `create-new`
 * (Epic 38 close-out, review finding).
 */
export interface ChatEntityService {
  queryEntities(
    filters: { type?: string | string[]; is_current?: boolean },
    options?: { limit?: number }
  ): Promise<
    ChatServiceResult<{
      entities: Array<{
        id: string;
        name?: string;
        properties?: Record<string, any>;
      }>;
    }>
  >;
}

/** Existing Tag entity shape used for tag matching. */
export interface ExistingTagEntity {
  id: string;
  name: string;
  properties?: Record<string, any>;
}
