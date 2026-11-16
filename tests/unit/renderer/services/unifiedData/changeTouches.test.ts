// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it } from 'vitest';
import {
  changedIds,
  changeTouches,
} from '../../../../../src/renderer/src/services/unifiedData/changeTouches';
import type { Change } from '../../../../../src/renderer/src/services/unifiedData/UnifiedDataFacade.types';

const change = (extra: Partial<Change>): Change => ({
  entityType: 'contact',
  operation: 'updated',
  entityId: 'c1',
  ...extra,
});

describe('changedIds / changeTouches', () => {
  it('lists every id of a coalesced broadcast', () => {
    const c = change({ entityIds: ['c1', 'c2', 'c3'] });
    expect(changedIds(c)).toEqual(['c1', 'c2', 'c3']);
    expect(changeTouches(c, 'c3')).toBe(true);
    expect(changeTouches(c, 'c4')).toBe(false);
  });

  it('falls back to entityId for a single-id change', () => {
    expect(changedIds(change({}))).toEqual(['c1']);
    expect(changeTouches(change({}), 'c1')).toBe(true);
    expect(changeTouches(change({}), 'c2')).toBe(false);
  });

  it('falls back to entityId when entityIds is empty', () => {
    expect(changedIds(change({ entityIds: [] }))).toEqual(['c1']);
  });
});
