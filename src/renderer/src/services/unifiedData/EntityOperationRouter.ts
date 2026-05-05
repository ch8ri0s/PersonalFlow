// SPDX-License-Identifier: EUPL-1.2
/**
 * Standard CRUD + search routing for UnifiedDataService — maps a
 * `UnifiedQuery` to the corresponding IPC client call. No state, no
 * caching, no notifications — those are layered on top by the facade
 * and the result processor.
 *
 * Phase 2.3a split — extracted from UnifiedDataService.ts.
 */
import {
  entityDirectClient,
  searchClient,
} from '../../ipc/clients';
import type { UnifiedQuery, EntityType } from './UnifiedDataFacade.types';

/**
 * Convert lowercase entity types to PascalCase for the KG API
 * ('company' → 'Company', 'contact' → 'Contact').
 */
export function mapEntityType(entityType: EntityType): string {
  return entityType.charAt(0).toUpperCase() + entityType.slice(1);
}

export class EntityOperationRouter {
  async execute(query: UnifiedQuery): Promise<any> {
    const entityType = mapEntityType(query.entityType);

    switch (query.operation) {
      case 'get':
        return query.id
          ? await entityDirectClient.get({ id: query.id })
          : await entityDirectClient.getByType({
              type: entityType,
              filters: query.filters,
              sort: query.sort,
              limit: query.limit,
              offset: query.offset,
            });

      case 'create':
        return await entityDirectClient.create({
          type: entityType,
          data: query.data,
        });

      case 'update':
        return await entityDirectClient.update({
          id: query.id!,
          updates: query.data,
        });

      case 'delete':
        return await entityDirectClient.delete({ id: query.id! });

      case 'search':
        return await searchClient.fullText({
          query: query.searchTerm || '',
          entityTypes: [entityType],
        });

      default:
        return {
          success: false,
          data: null,
          error: `Unsupported operation: ${query.operation}`,
        };
    }
  }
}
