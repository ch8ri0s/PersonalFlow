// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for NetworkGraphProcessor — CTE row → network graph conversion.
 *
 * Focuses on edge `isCurrent` derivation: employment currency lives in the
 * relation's properties JSON (`is_current`), NOT in the row-level
 * `relation_is_current` column. The network CTE filters `r.is_current = 1`
 * (soft-delete flag), so the column is always 1 for returned rows — deriving
 * from it would render every former job as current employment.
 */
import { describe, it, expect } from 'vitest';
import { processQueryResults } from '../../../src/services/kg/relationship/helpers/NetworkGraphProcessor';

const rowToEntity = (row: any) => ({
  id: row.entity_id,
  type: row.entity_type,
  name: row.entity_name,
  properties: {},
});

/** CTE-shaped row: entity columns + relation columns on the same row. */
function makeRow(overrides: Record<string, unknown> = {}) {
  return {
    entity_id: 'contact-1',
    entity_type: 'Contact',
    entity_name: 'Jane Doe',
    depth: 1,
    path: JSON.stringify(['company-1', 'contact-1']),
    relation_type: 'works_at',
    from_entity_id: 'contact-1',
    to_entity_id: 'company-1',
    relation_is_current: 1,
    relation_properties: undefined as string | undefined,
    ...overrides,
  };
}

describe('processQueryResults — edge isCurrent derivation', () => {
  it('marks former employment via properties.is_current even though the row column is 1', () => {
    const rows = [
      makeRow({
        relation_properties: JSON.stringify({
          title: 'CTO',
          is_current: false,
          end_date: '2024-01-31',
        }),
      }),
    ];

    const { edges } = processQueryResults(rows, 'company-1', rowToEntity);

    expect(edges).toHaveLength(1);
    expect(edges[0].relationType).toBe('works_at');
    expect(edges[0].isCurrent).toBe(false);
  });

  it('marks current employment via properties.is_current true', () => {
    const rows = [
      makeRow({
        relation_properties: JSON.stringify({ title: 'CTO', is_current: true }),
      }),
    ];

    const { edges } = processQueryResults(rows, 'company-1', rowToEntity);

    expect(edges[0].isCurrent).toBe(true);
  });

  it('falls back to the row column when properties carry no is_current', () => {
    const rows = [
      makeRow({
        relation_properties: JSON.stringify({ title: 'CTO' }),
      }),
    ];

    const { edges } = processQueryResults(rows, 'company-1', rowToEntity);

    expect(edges[0].isCurrent).toBe(true);
  });

  it('leaves isCurrent undefined when neither property nor column is present', () => {
    const rows = [
      makeRow({
        relation_type: 'knows',
        relation_is_current: undefined,
        relation_properties: undefined,
      }),
    ];

    const { edges } = processQueryResults(rows, 'company-1', rowToEntity);

    expect(edges[0].isCurrent).toBeUndefined();
  });

  it('still exposes the parsed properties on the edge', () => {
    const rows = [
      makeRow({
        relation_properties: JSON.stringify({
          title: 'CTO',
          is_current: false,
        }),
      }),
    ];

    const { edges } = processQueryResults(rows, 'company-1', rowToEntity);

    expect(edges[0].properties).toEqual({ title: 'CTO', is_current: false });
  });
});
