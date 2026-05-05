// SPDX-License-Identifier: EUPL-1.2
/**
 * Post-processing pipeline for the result returned by EntityOperationRouter.
 *
 * Steps (in order):
 *   1. **Pagination unwrap** — backend `EntityQueryResult` shape
 *      (`{entities, total, limit, offset}`) is flattened: `data.entities`
 *      becomes `data` and pagination fields move to `meta`.
 *   2. **Domain transform** — for `get`/`Contact` queries, hydrate
 *      relationship-bearing fields (emails, phones, company, last
 *      interaction) via the batched ContactRelationshipsTransformer.
 *   3. **Cache** — successful gets are cached under the query's cache key.
 *   4. **Notify** — successful create/update/delete invalidate the cache
 *      for the affected entity type and notify local subscribers.
 *
 * Phase 2.3a split — extracted from UnifiedDataService.ts.
 */
import type {
  QueryResult,
  UnifiedQuery,
} from './UnifiedDataFacade.types';
import type { UnifiedDataCache } from './UnifiedDataCache';
import type { UnifiedDataSubscriptionManager } from './UnifiedDataSubscriptionManager';
import type { ContactRelationshipsTransformer } from './ContactRelationshipsTransformer';

export class QueryResultProcessor {
  constructor(
    private readonly cache: UnifiedDataCache,
    private readonly subscriptionManager: UnifiedDataSubscriptionManager,
    private readonly contactTransformer: ContactRelationshipsTransformer
  ) {}

  /* eslint-disable complexity, sonarjs/cognitive-complexity --
     inherited from pre-split UnifiedDataService; the four-step
     pipeline (unwrap → transform → cache → notify) is at exactly the
     boundary the rules flag. Named-stage decomposition queued for
     Phase 2.3b. */
  async process<T>(
    query: UnifiedQuery,
    result: any
  ): Promise<QueryResult<T>> {
    if (
      result.success &&
      result.data &&
      result.data.entities &&
      Array.isArray(result.data.entities)
    ) {
      const paginationMeta = {
        total: result.data.total,
        limit: result.data.limit,
        offset: result.data.offset,
      };
      result.data = result.data.entities;
      result.meta = paginationMeta;
    }

    if (
      result.success &&
      result.data &&
      query.operation === 'get' &&
      query.entityType === 'contact'
    ) {
      result.data = Array.isArray(result.data)
        ? await this.contactTransformer.transformMany(result.data)
        : result.data.type === 'Contact'
          ? await this.contactTransformer.transformOne(result.data)
          : result.data;
    }

    if (query.operation === 'get' && result.success && result.data) {
      this.cache.set(query, result.data);
    }

    if (
      ['create', 'update', 'delete'].includes(query.operation) &&
      result.success
    ) {
      this.cache.clear(query.entityType);
      this.subscriptionManager.notify({
        entityType: query.entityType,
        operation:
          query.operation === 'create'
            ? 'created'
            : query.operation === 'update'
              ? 'updated'
              : 'deleted',
        entityId: query.id || result.data?.id,
        data: result.data,
      });
    }

    return result;
  }
}
