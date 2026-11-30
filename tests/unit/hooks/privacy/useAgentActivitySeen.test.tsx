// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 71.6 — useAgentActivitySeen resolves a call's returned ids through
 * the batch entity read at render time: batched past the read's limit, a
 * name from the projected entity in a fixed fallback order, and "no longer
 * exists" for an id that does not come back.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import {
  seenEntityName,
  useAgentActivitySeen,
} from '../../../../src/renderer/src/hooks/privacy/useAgentActivitySeen';

const mockGetBatch = window.kg.entity.getBatch as unknown as ReturnType<
  typeof vi.fn
>;

describe('useAgentActivitySeen (Story 71.6)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reads in batches of at most 1000 ids', async () => {
    const ids = Array.from({ length: 1001 }, (_, i) => `id-${i}`);
    mockGetBatch.mockImplementation(
      async ({ ids: batch }: { ids: string[] }) => ({
        success: true,
        data: batch.map((id) => ({ id, name: `Name ${id}` })),
      })
    );
    const { result } = renderHook(() => useAgentActivitySeen('a-1', ids));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(mockGetBatch).toHaveBeenCalledTimes(2);
    expect(mockGetBatch.mock.calls[0][0].ids).toHaveLength(1000);
    expect(mockGetBatch.mock.calls[1][0].ids).toEqual(['id-1000']);
    if (result.current.status !== 'ready') throw new Error('not ready');
    expect(result.current.entities).toHaveLength(1001);
    expect(result.current.entities[1000]).toMatchObject({
      id: 'id-1000',
      exists: true,
      name: 'Name id-1000',
    });
  });

  it('an id that does not come back no longer exists; an unnamed one exists', async () => {
    mockGetBatch.mockResolvedValue({
      success: true,
      data: [
        { id: 'kept', entityType: 'Contact', displayName: 'Ann Lee' },
        { id: 'blank', entityType: 'Note', properties: {} },
      ],
    });
    const { result } = renderHook(() =>
      useAgentActivitySeen('a-1', ['kept', 'gone', 'blank', 'kept'])
    );
    await waitFor(() => expect(result.current.status).toBe('ready'));
    if (result.current.status !== 'ready') throw new Error('not ready');
    expect(result.current.entities).toEqual([
      { id: 'kept', exists: true, name: 'Ann Lee', entityType: 'Contact' },
      { id: 'gone', exists: false, name: null, entityType: null },
      { id: 'blank', exists: true, name: null, entityType: 'Note' },
    ]);
  });

  it('a failed read is an error; refused calls (null ids) read nothing', async () => {
    mockGetBatch.mockResolvedValue({ success: false, error: 'nope' });
    const failed = renderHook(() => useAgentActivitySeen('a-1', ['x']));
    await waitFor(() => expect(failed.result.current.status).toBe('error'));

    mockGetBatch.mockClear();
    const refused = renderHook(() => useAgentActivitySeen('a-2', null));
    expect(refused.result.current.status).toBe('idle');
    const empty = renderHook(() => useAgentActivitySeen('a-3', []));
    await waitFor(() =>
      expect(empty.result.current).toEqual({ status: 'ready', entities: [] })
    );
    expect(mockGetBatch).not.toHaveBeenCalled();
  });

  it('name fallback order: displayName, name, display_name, properties.name, first + last, title', () => {
    const full = {
      displayName: 'Display',
      name: 'Name',
      firstName: 'First',
      lastName: 'Last',
      properties: {
        display_name: 'Prop display',
        name: 'Prop name',
        title: 'Title',
      },
    };
    expect(seenEntityName(full)).toBe('Display');
    expect(seenEntityName({ ...full, displayName: ' ' })).toBe('Name');
    expect(seenEntityName({ ...full, displayName: null, name: null })).toBe(
      'Prop display'
    );
    expect(
      seenEntityName({
        ...full,
        displayName: null,
        name: null,
        properties: { name: 'Prop name', title: 'Title' },
      })
    ).toBe('Prop name');
    expect(
      seenEntityName({
        firstName: 'First',
        lastName: 'Last',
        properties: { title: 'Title' },
      })
    ).toBe('First Last');
    expect(seenEntityName({ firstName: 'Solo' })).toBe('Solo');
    expect(seenEntityName({ properties: { title: 'Title' } })).toBe('Title');
    expect(seenEntityName({})).toBeNull();
  });
});
