// SPDX-License-Identifier: EUPL-1.2
/**
 * In-memory entity-store double that GENUINELY FILTERS.
 *
 * Extracted from `tests/unit/plugins/linkedin/extensionCaptureConsent.test.ts`
 * (Story 62.1). The reason it matters: the pre-existing `ConsentService` tests
 * stub `queryEntities` as a `vi.fn()` returning a fixed array, so a lookup that
 * matched the WRONG rows still looked green — which is exactly how the missing
 * `ALLOWED_JSON_PATHS` entries survived. A double that cannot fail proves
 * nothing; this one filters by type and by every property in the filter, and
 * honours `limit`, so a per-integration / per-consent_type lookup is really
 * asserted.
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
      // The real EntityUpdateService merges `updates.properties`; callers that
      // pass fields at the top level are the known silent-no-op defect, so this
      // double reproduces BOTH shapes rather than papering over either.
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
