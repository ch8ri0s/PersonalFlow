// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, vi } from 'vitest';

// Stub `electron` BEFORE importing the SUT — `preload/merge.ts` imports
// from 'electron' at module-init time.
const invokeMock = vi.fn();
vi.mock('electron', () => ({
  ipcRenderer: {
    invoke: (...args: unknown[]) => invokeMock(...args),
  },
}));

import { mergeAPI } from '../../../src/main/preload/merge';

/**
 * The renderer's `mergeDirectClient` snake-cases every outgoing key before
 * it reaches this bridge, so the two-record merge methods receive
 * `primary_entity_id` / `duplicate_entity_ids` / `field_selections`.
 * Reading camelCase keys here broke every merge from the Duplicates page
 * ("duplicateEntityIds is not iterable").
 */
describe('preload merge bridge — snake_case params from mergeDirectClient', () => {
  const params = {
    primary_entity_id: 'p-1',
    duplicate_entity_ids: ['d-1', 'd-2'],
    field_selections: { first_name: 'd-1' },
  };

  beforeEach(() => {
    invokeMock.mockReset();
    invokeMock.mockResolvedValue({ success: true });
  });

  it('execute sends the primary first, then every duplicate, with the selections', async () => {
    await mergeAPI.execute({ ...params, create_snapshot: true });
    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock).toHaveBeenCalledWith('merge:execute', {
      source_entity_ids: ['p-1', 'd-1', 'd-2'],
      field_selections: { first_name: 'd-1' },
    });
  });

  it('validate sends the same source ids and selections', async () => {
    await mergeAPI.validate(params);
    expect(invokeMock).toHaveBeenCalledWith('merge:validate', {
      source_entity_ids: ['p-1', 'd-1', 'd-2'],
      field_selections: { first_name: 'd-1' },
    });
  });

  it('preview defaults missing selections to an empty object', async () => {
    await mergeAPI.preview({
      primary_entity_id: 'p-1',
      duplicate_entity_ids: ['d-1'],
    });
    expect(invokeMock).toHaveBeenCalledWith('merge:preview', {
      source_entity_ids: ['p-1', 'd-1'],
      field_selections: {},
    });
  });

  it('preview forwards selections when given', async () => {
    await mergeAPI.preview(params);
    expect(invokeMock).toHaveBeenCalledWith('merge:preview', {
      source_entity_ids: ['p-1', 'd-1', 'd-2'],
      field_selections: { first_name: 'd-1' },
    });
  });

  it('getHistory forwards the entity filter, limit and offset', async () => {
    await mergeAPI.getHistory({ entity_id: 'e-1', limit: 5, offset: 10 });
    expect(invokeMock).toHaveBeenCalledWith('merge:get-history', {
      entity_id: 'e-1',
      limit: 5,
      offset: 10,
    });
  });

  it('getHistory omits limit and offset when not given', async () => {
    await mergeAPI.getHistory();
    expect(invokeMock).toHaveBeenCalledWith('merge:get-history', {
      entity_id: undefined,
    });
  });

  it('createSnapshot forwards the entity id and metadata', async () => {
    await mergeAPI.createSnapshot({ entity_id: 'e-1', metadata: { why: 'x' } });
    expect(invokeMock).toHaveBeenCalledWith('merge:create-snapshot', {
      entity_id: 'e-1',
      metadata: { why: 'x' },
    });
  });

  it('createSnapshot omits metadata when not given', async () => {
    await mergeAPI.createSnapshot({ entity_id: 'e-1' });
    expect(invokeMock).toHaveBeenCalledWith('merge:create-snapshot', {
      entity_id: 'e-1',
    });
  });
});
