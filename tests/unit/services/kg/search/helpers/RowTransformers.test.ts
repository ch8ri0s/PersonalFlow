// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { RowTransformers } from '../../../../../../src/services/kg/search/helpers/RowTransformers';

describe('RowTransformers.rowToEntity', () => {
  const row = {
    id: 'c1',
    type: 'Contact',
    name: 'Ada',
    properties: '{"first_name":"Ada"}',
    is_current: 1,
  };

  it('carries last_interaction_at for the NL recency filter (Story 89.5)', () => {
    const entity = RowTransformers.rowToEntity({
      ...row,
      last_interaction_at: '2026-01-02T00:00:00.000Z',
    });
    expect(entity.last_interaction_at).toBe('2026-01-02T00:00:00.000Z');
    expect(entity.properties).toEqual({ first_name: 'Ada' });
  });

  it('leaves last_interaction_at undefined when the column is null', () => {
    const entity = RowTransformers.rowToEntity({
      ...row,
      last_interaction_at: null,
    });
    expect(entity.last_interaction_at).toBeUndefined();
  });
});
