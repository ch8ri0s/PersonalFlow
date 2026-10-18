/**
 * In-memory fake of the entity + relationship ports TaskService depends on.
 * Mirrors the real services' observable behaviour: soft delete flips
 * `is_current`, null property values delete the key on update, and
 * relation queries only return current rows.
 */
import { vi } from 'vitest';

export interface FakeEntity {
  id: string;
  type: string;
  name: string | null;
  properties: Record<string, any>;
  is_current: number;
  created_at: string;
  updated_at: string;
}

export interface FakeRelation {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  is_current: number;
}

/** A vi.fn whose implementation is synchronous but whose result is a promise. */
function resolvedFn<A extends unknown[], R>(impl: (...args: A) => R) {
  return vi.fn((...args: A) => Promise.resolve(impl(...args)));
}

function toTypeList(type: string | string[] | undefined): string[] | null {
  if (!type) return null;
  return Array.isArray(type) ? type : [type];
}

export function createFakeTaskGraph() {
  const entities = new Map<string, FakeEntity>();
  const relations = new Map<string, FakeRelation>();
  let seq = 0;
  let clock = Date.UTC(2026, 0, 1);

  const nextTs = () => {
    clock += 1000;
    return new Date(clock).toISOString();
  };

  const entityService = {
    createEntity: resolvedFn((type: string, data: Record<string, any>) => {
      const id = `${type.toLowerCase()}-${++seq}`;
      const { name, ...properties } = data;
      const ts = nextTs();
      const entity: FakeEntity = {
        id,
        type,
        name: name ?? null,
        properties: { ...(name === undefined ? {} : { name }), ...properties },
        is_current: 1,
        created_at: ts,
        updated_at: ts,
      };
      entities.set(id, entity);
      return { success: true, data: entity as any };
    }),
    getEntity: resolvedFn((id: string) => {
      const e = entities.get(id);
      return { success: true, data: (e?.is_current ? e : null) as any };
    }),
    updateEntity: resolvedFn(
      (
        id: string,
        updates: { name?: string; properties?: Record<string, any> }
      ) => {
        const e = entities.get(id);
        if (!e) return { success: false, error: 'not found' };
        if (updates.name !== undefined) e.name = updates.name;
        for (const [k, v] of Object.entries(updates.properties ?? {})) {
          if (v === null) delete e.properties[k];
          else e.properties[k] = v;
        }
        e.updated_at = nextTs();
        return { success: true, data: e as any };
      }
    ),
    deleteEntity: resolvedFn((id: string) => {
      const e = entities.get(id);
      if (!e) return { success: false, error: 'not found' };
      e.is_current = 0;
      return { success: true, data: { deleted: true } as any };
    }),
    batchGet: resolvedFn((ids: string[]) => ({
      success: true,
      data: ids
        .map((i) => entities.get(i))
        .filter((e): e is FakeEntity => !!e && e.is_current === 1) as any[],
    })),
    searchEntities: resolvedFn((filters: { type?: string | string[] }) => {
      const types = toTypeList(filters.type);
      return {
        success: true,
        data: [...entities.values()].filter(
          (e) => e.is_current === 1 && (!types || types.includes(e.type))
        ) as any[],
      };
    }),
  };

  const relationshipService = {
    createRelation: resolvedFn(
      (opts: { from: string; to: string; type: string }) => {
        const id = `rel-${++seq}`;
        const rel: FakeRelation = {
          id,
          from_entity_id: opts.from,
          to_entity_id: opts.to,
          relation_type: opts.type,
          is_current: 1,
        };
        relations.set(id, rel);
        return { success: true, data: rel as any };
      }
    ),
    deleteRelation: resolvedFn((id: string) => {
      const r = relations.get(id);
      if (!r) return { success: false, error: 'not found' };
      r.is_current = 0;
      return { success: true };
    }),
    queryRelations: resolvedFn(
      (opts: {
        from_entity_id?: string;
        to_entity_id?: string;
        relation_type?: string;
      }) => ({
        success: true,
        data: [...relations.values()].filter(
          (r) =>
            r.is_current === 1 &&
            (!opts.from_entity_id ||
              r.from_entity_id === opts.from_entity_id) &&
            (!opts.to_entity_id || r.to_entity_id === opts.to_entity_id) &&
            (!opts.relation_type || r.relation_type === opts.relation_type)
        ) as any[],
      })
    ),
  };

  function seed(type: string, name: string): string {
    const id = `${type.toLowerCase()}-${++seq}`;
    const ts = nextTs();
    entities.set(id, {
      id,
      type,
      name,
      properties: { name },
      is_current: 1,
      created_at: ts,
      updated_at: ts,
    });
    return id;
  }

  return { entities, relations, entityService, relationshipService, seed };
}
