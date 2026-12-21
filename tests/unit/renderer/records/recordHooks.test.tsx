// SPDX-License-Identifier: EUPL-1.2
/**
 * Slice 1b — data hooks behind the typed-records UI, over mocked typed clients.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  attributeList: vi.fn(),
  recordsQuery: vi.fn(),
  valueSet: vi.fn(),
  viewList: vi.fn(),
  viewCreate: vi.fn(),
  viewUpdate: vi.fn(),
  getBatch: vi.fn(),
}));
vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  attributeClient: { list: mocks.attributeList },
  recordsClient: { query: mocks.recordsQuery },
  attributeValueClient: { set: mocks.valueSet },
  viewClient: {
    list: mocks.viewList,
    create: mocks.viewCreate,
    update: mocks.viewUpdate,
  },
  kgEntityClient: { getBatch: mocks.getBatch },
}));

import {
  useRecordAttributes,
  useRecordValues,
  useRecordFilterContacts,
  useRecordViews,
} from '../../../../src/renderer/src/components/records/recordHooks';
import { TIER } from './recordsTestKit';

const ok = (data: unknown) => ({ success: true, data });
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
const tierA = {
  op: 'and' as const,
  children: [
    {
      field: { kind: 'attr' as const, attributeId: 'tier' },
      operator: 'eq' as const,
      value: 'optA',
    },
  ],
};

beforeEach(() => {
  for (const fn of Object.values(mocks)) fn.mockReset();
});

describe('useRecordAttributes', () => {
  it('loads Contact attributes and reports a failure', async () => {
    mocks.attributeList.mockResolvedValueOnce(ok([TIER]));
    const { result } = renderHook(() => useRecordAttributes());
    await waitFor(() => expect(result.current.attributes).toEqual([TIER]));
    expect(mocks.attributeList).toHaveBeenCalledWith({ entityType: 'Contact' });

    mocks.attributeList.mockResolvedValueOnce({
      success: false,
      error: 'down',
    });
    await act(() => result.current.reload());
    expect(result.current.error).toBe('down');
  });
});

describe('useRecordValues', () => {
  it('reads the visible ids in chunks of 100 through the builtin id filter', async () => {
    const ids = Array.from({ length: 150 }, (_, i) => `c${i}`);
    mocks.recordsQuery.mockImplementation(async ({ viewConfig }: any) =>
      ok({
        rows: viewConfig.filter.value
          .slice(0, 1)
          .map((id: string) => ({ id, values: { tier: 'optA' } })),
        total: 1,
      })
    );
    const { result } = renderHook(() => useRecordValues(ids));
    await waitFor(() =>
      expect(Object.keys(result.current.values)).toEqual(['c0', 'c100'])
    );
    expect(mocks.recordsQuery).toHaveBeenCalledTimes(2);
    expect(mocks.recordsQuery.mock.calls[0][0]).toEqual({
      entityType: 'Contact',
      viewConfig: {
        filter: {
          field: { kind: 'builtin', name: 'id' },
          operator: 'in',
          value: ids.slice(0, 100),
        },
      },
      limit: 100,
    });
  });

  it('writes one value then re-reads; a failed write throws', async () => {
    mocks.recordsQuery.mockResolvedValue(ok({ rows: [], total: 0 }));
    mocks.valueSet.mockResolvedValueOnce(ok({ changed: ['tier'] }));
    const { result } = renderHook(() => useRecordValues(['c1']));
    await waitFor(() => expect(mocks.recordsQuery).toHaveBeenCalledTimes(1));
    await act(() => result.current.setValue('c1', 'tier', 'optA'));
    expect(mocks.valueSet).toHaveBeenCalledWith({
      entityId: 'c1',
      values: { tier: 'optA' },
    });
    expect(mocks.recordsQuery).toHaveBeenCalledTimes(2);

    mocks.valueSet.mockResolvedValueOnce({
      success: false,
      error: 'bad value',
    });
    await expect(result.current.setValue('c1', 'tier', 'nope')).rejects.toThrow(
      'bad value'
    );
  });

  it('does not query for an empty page', () => {
    renderHook(() => useRecordValues([]));
    expect(mocks.recordsQuery).not.toHaveBeenCalled();
  });

  it('keeps values for the newest visible contacts when an older query resolves last', async () => {
    const older = deferred<ReturnType<typeof ok>>();
    const newer = deferred<ReturnType<typeof ok>>();
    mocks.recordsQuery.mockImplementation(({ viewConfig }: any) => {
      const [id] = viewConfig.filter.value;
      return id === 'old-contact' ? older.promise : newer.promise;
    });
    const { result, rerender } = renderHook(({ ids }) => useRecordValues(ids), {
      initialProps: { ids: ['old-contact'] },
    });
    await waitFor(() => expect(mocks.recordsQuery).toHaveBeenCalledTimes(1));

    rerender({ ids: ['new-contact'] });
    await waitFor(() => expect(mocks.recordsQuery).toHaveBeenCalledTimes(2));
    await act(async () => {
      newer.resolve(
        ok({
          rows: [{ id: 'new-contact', values: { tier: 'optB' } }],
          total: 1,
        })
      );
      await newer.promise;
    });
    await waitFor(() =>
      expect(result.current.values).toEqual({
        'new-contact': { tier: 'optB' },
      })
    );

    await act(async () => {
      older.resolve(
        ok({
          rows: [{ id: 'old-contact', values: { tier: 'optA' } }],
          total: 1,
        })
      );
      await older.promise;
    });
    expect(result.current.values).toEqual({
      'new-contact': { tier: 'optB' },
    });
  });
});

describe('useRecordFilterContacts', () => {
  it('queries matching ids, then loads those contacts', async () => {
    mocks.recordsQuery.mockResolvedValue(
      ok({ rows: [{ id: 'c1', values: {} }], total: 1 })
    );
    mocks.getBatch.mockResolvedValue(ok([{ id: 'c1', firstName: 'Ada' }]));
    const { result } = renderHook(() => useRecordFilterContacts(tierA));
    await waitFor(() =>
      expect(result.current.contacts).toEqual([{ id: 'c1', firstName: 'Ada' }])
    );
    expect(result.current.total).toBe(1);
    expect(mocks.recordsQuery).toHaveBeenCalledWith({
      entityType: 'Contact',
      viewConfig: { filter: tierA },
      limit: 200,
    });
    expect(mocks.getBatch).toHaveBeenCalledWith({ ids: ['c1'] });
  });

  it('skips the batch read when nothing matches, and reports a query error', async () => {
    mocks.recordsQuery.mockResolvedValueOnce(ok({ rows: [], total: 0 }));
    const { result, rerender } = renderHook(
      ({ f }) => useRecordFilterContacts(f),
      {
        initialProps: { f: tierA as any },
      }
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.contacts).toEqual([]);
    expect(mocks.getBatch).not.toHaveBeenCalled();

    mocks.recordsQuery.mockResolvedValueOnce({
      success: false,
      error: 'Invalid filter: unknown attribute',
    });
    rerender({ f: { ...tierA, op: 'or' } });
    await waitFor(() =>
      expect(result.current.error).toBe('Invalid filter: unknown attribute')
    );
  });

  it('is inactive without a filter', () => {
    const { result } = renderHook(() => useRecordFilterContacts(null));
    expect(result.current).toMatchObject({
      contacts: [],
      total: 0,
      loading: false,
      error: null,
    });
    expect(mocks.recordsQuery).not.toHaveBeenCalled();
  });

  it('keeps the newest filter results when an older query resolves last', async () => {
    const older = deferred<ReturnType<typeof ok>>();
    const newer = deferred<ReturnType<typeof ok>>();
    mocks.recordsQuery.mockImplementation(({ viewConfig }: any) =>
      viewConfig.filter.op === 'and' ? older.promise : newer.promise
    );
    mocks.getBatch.mockImplementation(({ ids }: { ids: string[] }) =>
      Promise.resolve(ok(ids.map((id) => ({ id }))))
    );
    const { result, rerender } = renderHook(
      ({ filter }) => useRecordFilterContacts(filter),
      { initialProps: { filter: tierA as any } }
    );
    await waitFor(() => expect(mocks.recordsQuery).toHaveBeenCalledTimes(1));

    rerender({ filter: { ...tierA, op: 'or' } });
    await waitFor(() => expect(mocks.recordsQuery).toHaveBeenCalledTimes(2));
    await act(async () => {
      newer.resolve(
        ok({ rows: [{ id: 'new-contact', values: {} }], total: 1 })
      );
      await newer.promise;
    });
    await waitFor(() =>
      expect(result.current.contacts).toEqual([{ id: 'new-contact' }])
    );

    await act(async () => {
      older.resolve(
        ok({ rows: [{ id: 'old-contact', values: {} }], total: 1 })
      );
      await older.promise;
    });
    await waitFor(() => expect(mocks.getBatch).toHaveBeenCalledTimes(2));
    expect(result.current.contacts).toEqual([{ id: 'new-contact' }]);
  });
});

describe('useRecordViews', () => {
  it('lists, creates and updates Contact views', async () => {
    const view = { id: 'v1', name: 'Tier A', config: { filter: tierA } };
    mocks.viewList.mockResolvedValue(ok([view]));
    mocks.viewCreate.mockResolvedValue(ok(view));
    mocks.viewUpdate.mockResolvedValue(ok({ ...view, name: 'Tier A' }));
    const { result } = renderHook(() => useRecordViews());
    await waitFor(() => expect(result.current.views).toEqual([view]));

    let created: unknown;
    await act(async () => {
      created = await result.current.create('Tier A', { filter: tierA });
    });
    expect(created).toEqual(view);
    expect(mocks.viewCreate).toHaveBeenCalledWith({
      entityType: 'Contact',
      name: 'Tier A',
      config: { filter: tierA },
    });

    await act(async () => {
      await result.current.update('v1', { filter: null });
    });
    expect(mocks.viewUpdate).toHaveBeenCalledWith({
      id: 'v1',
      patch: { config: { filter: null } },
    });
    expect(mocks.viewList).toHaveBeenCalledTimes(3);
  });

  it('throws the backend message when a save fails', async () => {
    mocks.viewList.mockResolvedValue(ok([]));
    mocks.viewCreate.mockResolvedValue({
      success: false,
      error: 'View name must be 1-80 characters',
    });
    const { result } = renderHook(() => useRecordViews());
    await expect(result.current.create(' ', {})).rejects.toThrow(
      'View name must be 1-80 characters'
    );
  });
});
