// SPDX-License-Identifier: EUPL-1.2
/**
 * In-memory entity-store double that GENUINELY FILTERS.
 *
 * Extracted from `tests/unit/plugins/linkedin/extensionCaptureConsent.test.ts`
 * (Story 62.1). It filters by type and by every property in the filter, and
 * honours `limit` — so unlike a `vi.fn()` returning a fixed array, a caller that
 * looks up the WRONG rows fails here.
 *
 * ⚠️ WHAT THIS DOUBLE CANNOT DETECT. It filters on *any* key and has no model of
 * `ALLOWED_JSON_PATHS`, so it is blind to the defect that motivated Story 62.1:
 * removing `integration_type` / `consent_type` / `granted` from the allowlist
 * kills ZERO tests backed by this helper. Only
 * `tests/unit/services/kg/EntityQueryBuilder.consentFilter.test.ts` (real
 * builder, real SQLite) and the integration suite pin the allowlist. Use this
 * for caller logic; use those for anything that depends on a filter actually
 * being applied.
 *
 * Other fidelity gaps vs. real SQL: no `is_current` / `deleted_at` predicate;
 * ordering is reverse-insertion rather than `created_at DESC`; `offset` ignored;
 * booleans compared with `===` where SQLite compares integers.
 */
import { vi } from 'vitest';

export interface FakeEntity {
  id: string;
  type: string;
  properties: Record<string, any>;
  created_at?: string;
}

export interface FakeEntityStore {
  entityService: {
    createEntity: ReturnType<typeof vi.fn>;
    updateEntity: ReturnType<typeof vi.fn>;
    queryEntities: ReturnType<typeof vi.fn>;
    getEntity: ReturnType<typeof vi.fn>;
  };
  entities: FakeEntity[];
}

/**
 * @param seed rows the store starts with (later entries are treated as newer,
 *   mirroring `created_at DESC` ordering of the real query builder).
 */
export function createFakeEntityStore(
  seed: FakeEntity[] = []
): FakeEntityStore {
  const entities: FakeEntity[] = [...seed];
  let nextId = 1;

  const entityService = {
    createEntity: vi.fn(async (type: string, data: Record<string, any>) => {
      const entity = { id: `entity-${nextId++}`, type, properties: data };
      entities.push(entity);
      return { success: true, data: entity };
    }),
    updateEntity: vi.fn(async (id: string, updates: Record<string, any>) => {
      const entity = entities.find((e) => e.id === id);
      if (!entity) return { success: false, error: 'not found' };
      // Mirrors EntityServiceFacade.updateEntity:241-243, which auto-wraps
      // top-level fields: `updates.properties ? updates : { properties: updates }`.
      // Both call shapes therefore write. (An earlier comment here claimed
      // top-level fields were a silent no-op — that was wrong; it read
      // EntityUpdateService.mergeProperties without the facade in front of it.)
      Object.assign(entity.properties, updates.properties ?? updates);
      return { success: true, data: entity };
    }),
    queryEntities: vi.fn(
      async (
        filter: { type?: string; properties?: Record<string, any> },
        options?: { limit?: number }
      ) => {
        const matches = entities
          .filter((e) => {
            if (filter.type && e.type !== filter.type) return false;
            return Object.entries(filter.properties ?? {}).every(
              ([key, value]) => e.properties[key] === value
            );
          })
          // Newest first, like `ORDER BY created_at DESC`.
          .reverse();
        const limited =
          typeof options?.limit === 'number'
            ? matches.slice(0, options.limit)
            : matches;
        return {
          success: true,
          data: {
            entities: limited,
            total: matches.length,
            limit: options?.limit ?? limited.length,
            offset: 0,
          },
        };
      }
    ),
    getEntity: vi.fn(),
  };

  return { entityService, entities };
}
