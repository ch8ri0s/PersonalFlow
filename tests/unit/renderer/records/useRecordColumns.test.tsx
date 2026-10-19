// SPDX-License-Identifier: EUPL-1.2
/**
 * Slice 1b — one contacts-table column per custom Contact field, each cell
 * bound to that contact's stored value.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import {
  render,
  renderHook,
  screen,
  waitFor,
  fireEvent,
} from '@testing-library/react';

const mocks = vi.hoisted(() => ({ query: vi.fn(), set: vi.fn() }));
vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  recordsClient: { query: mocks.query },
  attributeValueClient: { set: mocks.set },
  historyClient: { field: vi.fn() },
}));

import {
  useRecordColumns,
  withRecordColumns,
} from '../../../../src/renderer/src/components/records/useRecordColumns';
import { installRecordsLocale, enText, TIER, SCORE } from './recordsTestKit';

describe('useRecordColumns', () => {
  beforeEach(() => {
    installRecordsLocale();
    mocks.query.mockReset().mockResolvedValue({
      success: true,
      data: { rows: [{ id: 'c1', values: { tier: 'optA' } }], total: 1 },
    });
    mocks.set
      .mockReset()
      .mockResolvedValue({ success: true, data: { changed: ['tier'] } });
  });

  it('builds one non-sortable column per attribute, headed by its title', () => {
    const { result } = renderHook(() =>
      useRecordColumns([TIER, SCORE], [{ id: 'c1' }])
    );
    expect(
      result.current.map((c) => [c.id, c.header, c.enableSorting])
    ).toEqual([
      ['attr:tier', 'Tier', false],
      ['attr:score', 'Score', false],
    ]);
  });

  it('renders the stored value and writes edits for that contact', async () => {
    const { result } = renderHook(() =>
      useRecordColumns([TIER], [{ id: 'c1' }])
    );
    await waitFor(() => expect(mocks.query).toHaveBeenCalled());
    const Cell = () => {
      const column = result.current[0];
      const cell = column.cell as (ctx: unknown) => React.ReactNode;
      return <>{cell({ row: { original: { id: 'c1' } } })}</>;
    };
    const { rerender } = render(<Cell />);
    await waitFor(() => {
      rerender(<Cell />);
      expect(
        screen.getByLabelText(enText('records.value.edit', { field: 'Tier' }))
      ).toHaveValue('optA');
    });
    fireEvent.change(
      screen.getByLabelText(enText('records.value.edit', { field: 'Tier' })),
      {
        target: { value: 'optB' },
      }
    );
    await waitFor(() =>
      expect(mocks.set).toHaveBeenCalledWith({
        entityId: 'c1',
        values: { tier: 'optB' },
      })
    );
  });

  it('withRecordColumns puts custom columns before the row actions', () => {
    const base = [{ id: 'name' }, { id: 'tags' }, { id: 'actions' }] as never[];
    const extra = [{ id: 'attr:tier' }] as never[];
    expect(withRecordColumns(base, extra).map((c: any) => c.id)).toEqual([
      'name',
      'tags',
      'attr:tier',
      'actions',
    ]);
    expect(withRecordColumns(base, undefined)).toBe(base);
    expect(withRecordColumns(base, [])).toBe(base);
  });

  it('returns no columns when there are no custom fields', () => {
    const { result } = renderHook(() => useRecordColumns([], [{ id: 'c1' }]));
    expect(result.current).toEqual([]);
  });
});
