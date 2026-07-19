// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for buildNetworkCTEQuery (NetworkCTEQueryBuilder).
 *
 * This builder is a PURE function — it emits a recursive-CTE SQL string plus a
 * bound-parameter array and never touches the database. We assert on the
 * generated SQL SHAPE and the exact parameter ordering, which is the
 * mutant-killing surface: a regression that drops the `is_current` guard, the
 * depth bound, or the bidirectional projection would silently return the wrong
 * neighbours at runtime (this layer already shipped exactly that class of bug).
 */
import { describe, it, expect } from 'vitest';
import { buildNetworkCTEQuery } from '../../../../../src/services/kg/relationship/helpers/NetworkCTEQueryBuilder';
import type { NetworkQueryOptions } from '../../../../../src/services/kg/RelationshipService.types';

/** Collapse all runs of whitespace so structural assertions are indentation-proof. */
function flat(sql: string): string {
  return sql.replace(/\s+/g, ' ').trim();
}

const baseOptions: NetworkQueryOptions = { entity_id: 'root-entity' };

describe('buildNetworkCTEQuery', () => {
  it('emits the base case seeded with the entity_id placeholder at depth 0', () => {
    const { cteQuery } = buildNetworkCTEQuery(baseOptions, 3, 'both');
    const sql = flat(cteQuery);

    expect(sql).toContain('WITH RECURSIVE network(');
    expect(sql).toContain('? as entity_id');
    expect(sql).toContain('0 as depth');
  });

  it('guards the recursive step with the depth bound and is_current filter', () => {
    const { cteQuery } = buildNetworkCTEQuery(baseOptions, 3, 'both');
    const sql = flat(cteQuery);

    // The depth bound must be a strict "< ?" so it never exceeds maxDepth.
    expect(sql).toContain('WHERE n.depth < ?');
    // Soft-deleted / lifecycle-ended relations must be excluded from traversal.
    expect(sql).toContain('AND r.is_current = 1');
  });

  it('projects the neighbour and joins on from_entity_id for outgoing traversal', () => {
    const { cteQuery } = buildNetworkCTEQuery(baseOptions, 2, 'outgoing');
    const sql = flat(cteQuery);

    expect(sql).toContain('r.to_entity_id as entity_id');
    expect(sql).toContain('JOIN relations r ON r.from_entity_id = n.entity_id');
    // Outgoing must NOT walk the reverse edge.
    expect(sql).not.toContain(
      'JOIN relations r ON r.to_entity_id = n.entity_id'
    );
  });

  it('projects the neighbour and joins on to_entity_id for incoming traversal', () => {
    const { cteQuery } = buildNetworkCTEQuery(baseOptions, 2, 'incoming');
    const sql = flat(cteQuery);

    expect(sql).toContain('r.from_entity_id as entity_id');
    expect(sql).toContain('JOIN relations r ON r.to_entity_id = n.entity_id');
    expect(sql).not.toContain(
      'JOIN relations r ON r.from_entity_id = n.entity_id'
    );
  });

  it('walks BOTH edge directions for "both" so a to-only node still finds neighbours', () => {
    const { cteQuery } = buildNetworkCTEQuery(baseOptions, 2, 'both');
    const sql = flat(cteQuery);

    // The CASE flips the projected neighbour depending on which side matched.
    expect(sql).toContain(
      'CASE WHEN r.from_entity_id = n.entity_id THEN r.to_entity_id ELSE r.from_entity_id'
    );
    // The join must accept a match on EITHER endpoint (one-way storage fix).
    expect(sql).toContain(
      'JOIN relations r ON (r.from_entity_id = n.entity_id OR r.to_entity_id = n.entity_id)'
    );
  });

  it('selects DISTINCT relation rows and drops the seed row (relation_id IS NOT NULL)', () => {
    const { cteQuery } = buildNetworkCTEQuery(baseOptions, 3, 'both');
    const sql = flat(cteQuery);

    expect(sql).toContain('SELECT DISTINCT');
    expect(sql).toContain('FROM network WHERE relation_id IS NOT NULL');
  });

  it('binds exactly [entity_id, maxDepth] when no relation-type filter is given', () => {
    const { params } = buildNetworkCTEQuery({ entity_id: 'e-1' }, 4, 'both');
    expect(params).toEqual(['e-1', 4]);
  });

  it('appends a relation_type IN (...) clause with one placeholder per type', () => {
    const { cteQuery, params } = buildNetworkCTEQuery(
      { entity_id: 'e-1', relation_types: ['works_at', 'knows'] },
      2,
      'both'
    );
    const sql = flat(cteQuery);

    expect(sql).toContain('AND r.relation_type IN (?,?)');
    // Types are appended AFTER the [entity_id, maxDepth] pair, in order.
    expect(params).toEqual(['e-1', 2, 'works_at', 'knows']);
  });

  it('omits the relation_type clause when the filter list is empty', () => {
    const { cteQuery, params } = buildNetworkCTEQuery(
      { entity_id: 'e-1', relation_types: [] },
      2,
      'both'
    );
    expect(flat(cteQuery)).not.toContain('relation_type IN');
    expect(params).toEqual(['e-1', 2]);
  });

  it('carries valid_to and is_current through the projected relation columns', () => {
    // These columns feed rowToRelation → an edge dropping them would lose
    // supersede/soft-delete state on every network edge.
    const { cteQuery } = buildNetworkCTEQuery(baseOptions, 1, 'both');
    const sql = flat(cteQuery);

    expect(sql).toContain('r.valid_to as valid_to');
    expect(sql).toContain('r.is_current as is_current');
  });
});
