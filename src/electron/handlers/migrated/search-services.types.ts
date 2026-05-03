// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Search IPC handler factory functions.
 *
 * Replaces the previous dependency on `Services` (the 30+ field aggregate
 * from src/types/serviceManager.ts) inside searchHandlers.ts. The narrow
 * interface lists only the fields the search handlers actually consume,
 * so missing-field bugs are caught at compile time instead of failing at
 * runtime, and the dependency surface of this handler is explicit.
 *
 * Follows the per-handler narrow-interface pattern established by PR #253
 * (see src/plugins/apple-contacts/handlers/handler-services.types.ts).
 *
 * Field names match `Services` exactly so wiring (registerHandlers.ts)
 * does not need to change.
 *
 * Phase 3.1 wider — pilot for the broader handler-narrowing rollout.
 */

/**
 * NOTE on the `any | null` typing:
 *
 * The runtime SearchServiceFacade exposes methods (quickSearch,
 * getConnectionDegrees, getConnectionsByDegree, findAllPaths, plus
 * extra params on searchByName / semanticSearch / fullTextSearch /
 * findByEmail / findByPhone / findDuplicates) that are NOT yet
 * declared in the `SearchService` interface at
 * `src/services/kg/SearchService.types.ts`. Adopting `SearchService`
 * here would break the build until that interface is brought in line
 * with the facade — out of scope for this pilot. Mirrors the `any | null`
 * shape currently used in `src/types/serviceManager.ts`.
 *
 * Follow-up: tighten `SearchService` to match the facade, then change
 * this field to `SearchService | null`.
 */
export interface SearchHandlerServices {
  /**
   * Unified search facade — name/email/phone lookup, semantic + full-text
   * search, duplicate detection, company dashboard query, and KG path /
   * connection-degree network traversal.
   */
  kgSearchService: any | null;
}
