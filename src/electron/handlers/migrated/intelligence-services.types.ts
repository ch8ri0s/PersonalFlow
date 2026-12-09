// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Core Intelligence IPC handler factory
 * functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields, src/types/serviceManager.ts) used inside
 * src/electron/handlers/migrated/intelligenceHandlers.ts. The narrow
 * interface lists only the fields these handlers actually consume, so
 * missing-field bugs are caught at compile time and unrelated service
 * refactors no longer cascade through intelligenceHandlers.
 *
 * Field names match the legacy `Services` interface exactly so the wide
 * aggregate is structurally assignable to this narrow interface — wiring
 * in registerHandlers.ts does not need to change.
 *
 * Follows the per-handler narrow-interface pattern established by PR #253
 * (see src/plugins/apple-contacts/handlers/handler-services.types.ts) and
 * the Phase 3.1 batches (system / search / entity / relation / network /
 * navigation / metrics / bookmark / suggestion / contact-intelligence /
 * import-workflow / merge-workflow / user / ai / connector / privacy,
 * PRs #268-#288, #300-#309).
 *
 * Phase 3.1 wider — batch 6.
 */

import type { GenerationPort } from '../../../services/ai/GenerationPort';
import type { SearchService } from '../../../services/kg/SearchService.types';
import type { RelationshipService } from '../../../services/kg/RelationshipService.types';
import type { LocalAIStatusReader } from '../../../services/kg/intelligence/NLQueryService';

export interface IntelligenceHandlerServices {
  /**
   * IntelligenceService facade — backs every `kg:intelligence:*` channel:
   * `generateText`, `enrichEntity`, `extractEntities`, `generateEmbedding`,
   * the extraction queue (`status` / `enqueue` / `cancel` / `result`), the
   * embedding queue (`status` / `enqueue` / `cancel` / `result`), AI
   * provider status (`ai:status`), and the embedding coverage / backfill
   * helpers. Presence is gated for each handler to short-circuit with
   * `SERVICE_UNAVAILABLE` when the service hasn't been wired.
   *
   * Typed as `any | null` (matching the legacy `Services` field) rather
   * than `IntelligenceServiceFacade` because the formal `IntelligenceService`
   * interface in IntelligenceService.types.ts only declares
   * `generateEmbedding`, `extractEntities`, and `extractEntitiesFromHTML`.
   * The remaining methods invoked here (`generateText`, `enrichEntity`,
   * `enqueueExtraction`, `getExtractionResult`, `cancelExtraction`,
   * `getExtractionQueueStatus`, `queueEntityEmbedding`,
   * `getEmbeddingQueueStatus`, `getEmbeddingResult`,
   * `cancelEmbeddingRequest`, `getAIStatus`, `getEmbeddingCoverage`,
   * `backfillEmbeddings`) live on the facade implementation but are not
   * part of any published interface, so tightening the type would require
   * a service-layer fix that's out of scope for the handler-narrowing pass.
   * Same caveat as `ai-services.types.ts` (batch 5) and
   * `contact-intelligence-services.types.ts` (batch 4).
   */
  kgIntelligenceService: any;

  /**
   * EntityService facade — used by `kg:intelligence:embedding:enqueue`
   * to fetch the entity (`getEntity(entity_id)`) before queueing it for
   * embedding via `queueEntityEmbedding`.
   *
   * Typed as `any | null` (matching the legacy `Services` field) for the
   * same reason as `entity-services.types.ts`: the `EntityService` interface
   * in EntityService.types.ts is incomplete, and importing the concrete
   * facade exposes pre-existing Entity-shape mismatches that are out of
   * scope for the handler-narrowing pass.
   */
  kgEntityService: any;

  /**
   * SearchService facade — used by `kg:intelligence:nlQuery` (Story 29.3).
   * Passed to `NLQueryExecutor` so the natural-language query pipeline can
   * delegate to the unified search facade for entity lookups.
   *
   * Typed against the canonical `SearchService` alias for
   * `SearchServiceFacade` (see search-services.types.ts), so the compiler
   * verifies the constructor wiring matches the facade's actual surface.
   */
  kgSearchService: SearchService | null;

  /**
   * RelationshipService facade — used by `kg:intelligence:nlQuery`
   * (Story 29.3). Passed to `NLQueryExecutor` so the natural-language query
   * pipeline can resolve graph traversals against the relationship facade.
   *
   * Typed against the canonical `RelationshipService` alias for
   * `RelationshipServiceFacade` (see relation-services.types.ts), so the
   * compiler verifies the constructor wiring matches the facade's actual
   * surface.
   */
  kgRelationshipService: RelationshipService | null;

  /**
   * Generation port (`LLMProviderRegistry`, a stateless delegate over
   * AIProviderManager — AD-29) used by `kg:intelligence:nlQuery`
   * (Story 29.3) to construct the `NLQueryService`; absence short-circuits
   * the handler with `NL_QUERY_NO_PROVIDER`. The handler tracks identity
   * changes on this reference to lazily rebuild the NL query service.
   */
  llmRegistry: GenerationPort | null;

  /**
   * Local AI status reader (`AIProviderManager`, Story 91.5): the NL query
   * gate answers `NL_QUERY_NO_PROVIDER` without calling the port unless the
   * status is `ready`. Absent → no gate (the port is called as before).
   */
  aiProviderManager?: LocalAIStatusReader | null;
}
