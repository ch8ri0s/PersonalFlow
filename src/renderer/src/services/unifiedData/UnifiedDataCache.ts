// SPDX-License-Identifier: EUPL-1.2
/**
 * In-memory cache for UnifiedDataService GET results, keyed by a
 * deterministic stringification of the UnifiedQuery (type + op + id +
 * filters + relations + sort + pagination). Plain Map under the hood —
 * no eviction, no TTL: entries are dropped when the entity type is
 * mutated (clearCache(type)) or when the renderer reloads.
 *
 * Phase 2.3a split — extracted from UnifiedDataService.ts.
 */
import type {
  EntityType,
  UnifiedQuery,
} from './UnifiedDataFacade.types';

export class UnifiedDataCache {
  private readonly entries = new Map<string, any>();

  get<T = any>(query: UnifiedQuery): T | null {
    return this.entries.get(this.cacheKey(query)) || null;
  }

  set<T = any>(query: UnifiedQuery, value: T): void {
    this.entries.set(this.cacheKey(query), value);
  }

  clear(entityType?: EntityType): void {
    if (entityType) {
      for (const [key] of this.entries) {
        if (key.startsWith(`${entityType}:`)) {
          this.entries.delete(key);
        }
      }
    } else {
      this.entries.clear();
    }
  }

  cacheKey(query: UnifiedQuery): string {
    const parts: string[] = [
      query.entityType as string,
      query.operation as string,
    ];

    if (query.id) parts.push(query.id);
    if (query.filters) parts.push(JSON.stringify(query.filters));
    if (query.relations) parts.push(query.relations.join(','));
    if (query.sort) parts.push(JSON.stringify(query.sort));
    if (query.limit) parts.push(`limit:${query.limit}`);
    if (query.offset) parts.push(`offset:${query.offset}`);

    return parts.join(':');
  }
}
