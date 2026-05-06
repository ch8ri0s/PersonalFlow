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
import { isContact } from '../../../../services/kg/entityType';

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

  async process<T>(
    query: UnifiedQuery,
    result: any
  ): Promise<QueryResult<T>> {
    if (result.success && Array.isArray(result.data?.entities)) {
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
      result.data = await this.transformContactPayload(result.data);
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
        operation: toChangeOperation(query.operation),
        entityId: query.id || result.data?.id,
        data: result.data,
      });
    }

    return result;
  }

  /**
   * Hydrate a contact-shaped payload via the batched transformer.
   * Extracted to keep `process` free of nested ternaries.
   */
  private async transformContactPayload(data: any): Promise<any> {
    if (Array.isArray(data)) {
      return this.contactTransformer.transformMany(data);
    }
    if (isContact(data)) {
      return this.contactTransformer.transformOne(data);
    }
    return data;
  }
}

/**
 * Map a UnifiedQuery operation to the corresponding Change.operation
 * verb. Standalone module-scope helper so the ternary cascade isn't
 * inlined inside `notify(...)`.
 */
function toChangeOperation(
  op: 'create' | 'update' | 'delete' | string
): 'created' | 'updated' | 'deleted' {
  if (op === 'create') return 'created';
  if (op === 'update') return 'updated';
  return 'deleted';
}
