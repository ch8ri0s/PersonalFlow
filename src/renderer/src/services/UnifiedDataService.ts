// SPDX-License-Identifier: EUPL-1.2
/**
 * Unified Data Service — Knowledge Graph First.
 *
 * Single interface for all domain data access through the Knowledge
 * Graph. The 879-LOC implementation lives in `./unifiedData/` (Phase
 * 2.3a split). This file is kept so existing imports of `dataService`
 * (named OR default) from `services/UnifiedDataService` continue to
 * resolve to the same singleton — preserving the module-load
 * side-effect that registers the `kg:change` listener.
 */
export type {
  EntityType,
  QueryOperation,
  UnifiedQuery,
  QueryResult,
  Change,
  SubscribableEntityType,
} from './unifiedData/UnifiedDataFacade.types';

export { dataService, default } from './unifiedData/UnifiedDataFacade';
