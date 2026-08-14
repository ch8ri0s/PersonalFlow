// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for buildEntityNetworkQuery (EntityNetworkQueryBuilder).
 *
 * Pure SQL builder — no database access. The critical invariant is the DOUBLED
 * UNION ALL projection in the recursive step: relations are stored ONE
 * direction (works_at: contact→company, tagged_with: contact→tag), so expanding
 * a node that only ever appears as `to_entity_id` (a Company, a Tag) must follow
 * incoming edges too. This builder is the one that carries the bidirectional
 * fix; these tests pin its SQL shape, cycle guard, is_current guards, and the
 * exact parameter ordering across the base/relation-type/entity-type segments.
 */
import { describe, it, expect } from 'vitest';
import { buildEntityNetworkQuery } from '../../../../../src/services/kg/relationship/helpers/EntityNetworkQueryBuilder';

function flat(sql: string): string {
  return sql.replace(/\s+/g, ' ').trim();
}

describe('buildEntityNetworkQuery', () => {
  it('seeds the base case from the entities table filtered to is_current = 1', () => {
    const { query } = buildEntityNetworkQuery('root-id', 3);
    const sql = flat(query);

    expect(sql).toContain('WITH RECURSIVE network(');
    expect(sql).toContain(
      'FROM entities e WHERE e.id = ? AND e.is_current = 1'
    );
    expect(sql).toContain('0 as depth');
    expect(sql).toContain('json_array(e.id) as path');
  });

  it('emits BOTH anchor arms of the doubled UNION ALL (bidirectional traversal)', () => {
    const { query } = buildEntityNetworkQuery('root-id', 3);
    const sql = flat(query);

    // Forward arm: anchor on from_entity_id, neighbour is to_entity_id.
    expect(sql).toContain(
      'SELECT from_entity_id AS anchor_id, to_entity_id AS neighbor_id'
    );
    // Reverse arm: anchor on to_entity_id, neighbour is from_entity_id.
    expect(sql).toContain(
      'SELECT to_entity_id AS anchor_id, from_entity_id AS neighbor_id'
    );
    // The two arms are combined with UNION ALL (not a single OR-join).
    const forwardIdx = sql.indexOf('from_entity_id AS anchor_id');
    const unionIdx = sql.indexOf('UNION ALL', forwardIdx);
    const reverseIdx = sql.indexOf('to_entity_id AS anchor_id');
    expect(unionIdx).toBeGreaterThan(forwardIdx);
    expect(reverseIdx).toBeGreaterThan(unionIdx);
    // Neighbour is joined via the anchor, so a to-only node expands correctly.
    expect(sql).toContain('r ON r.anchor_id = n.entity_id');
  });

  it('preserves the original edge orientation for consumers', () => {
    // Both arms re-project the untouched from_entity_id / to_entity_id so the
    // caller can still tell which way the stored edge pointed.
    const { query } = buildEntityNetworkQuery('root-id', 3);
    const sql = flat(query);

    expect(sql).toContain('r.from_entity_id');
    expect(sql).toContain('r.to_entity_id');
    expect(sql).toContain('r.relation_type');
  });

  it('guards the recursion with depth bound, relation and entity is_current, and cycle detection', () => {
    const { query } = buildEntityNetworkQuery('root-id', 3);
    const sql = flat(query);

    expect(sql).toContain('n.depth < ?');
    expect(sql).toContain('AND r.is_current = 1');
    expect(sql).toContain('AND e.is_current = 1');
    // Cycle detection: never revisit a node already on the current path.
    expect(sql).toContain(
      'NOT EXISTS ( SELECT 1 FROM json_each(n.path) WHERE value = r.neighbor_id )'
    );
  });

  it('binds exactly [entityId, maxDepth] with no options', () => {
    const { params } = buildEntityNetworkQuery('root-id', 4);
    expect(params).toEqual(['root-id', 4]);
  });

  it('appends relation-type placeholders inside the recursive step, in order after the base params', () => {
    const { query, params } = buildEntityNetworkQuery('root-id', 2, {
      relationTypes: ['works_at', 'tagged_with'],
    });
    const sql = flat(query);

    expect(sql).toContain('AND r.relation_type IN (?,?)');
    expect(params).toEqual(['root-id', 2, 'works_at', 'tagged_with']);
  });

  it('appends entity-type placeholders to the final SELECT after any relation-type params', () => {
    const { query, params } = buildEntityNetworkQuery('root-id', 2, {
      relationTypes: ['works_at'],
      entityTypes: ['Company', 'Tag'],
    });
    const sql = flat(query);

    expect(sql).toContain('WHERE e.type IN (?,?)');
    // Order across segments: base → relationTypes → entityTypes.
    expect(params).toEqual(['root-id', 2, 'works_at', 'Company', 'Tag']);
  });

  it('orders results by depth then created_at so nearer nodes come first', () => {
    const { query } = buildEntityNetworkQuery('root-id', 3);
    const sql = flat(query);

    expect(sql).toContain('ORDER BY n.depth, e.created_at DESC');
  });

  it('omits both filter clauses when option lists are empty', () => {
    const { query, params } = buildEntityNetworkQuery('root-id', 2, {
      relationTypes: [],
      entityTypes: [],
    });
    const sql = flat(query);

    expect(sql).not.toContain('r.relation_type IN');
    expect(sql).not.toContain('e.type IN');
    expect(params).toEqual(['root-id', 2]);
  });
});
