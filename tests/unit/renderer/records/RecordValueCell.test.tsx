// SPDX-License-Identifier: EUPL-1.2
/**
 * Slice 1b — the custom-field cell in the contacts table: edits a value per
 * type and shows the field's history (custom fields only, ADR-0048).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';

const historyMock = vi.hoisted(() => vi.fn());
vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  historyClient: { field: historyMock },
}));

import { RecordValueCell } from '../../../../src/renderer/src/components/records/RecordValueCell';
import {
  installRecordsLocale,
  enText,
  TIER,
  SCORE,
  NOTES,
  SINCE,
} from './recordsTestKit';

describe('RecordValueCell', () => {
  const onSet = vi.fn();

  beforeEach(() => {
    installRecordsLocale();
    onSet.mockReset().mockResolvedValue(undefined);
    historyMock.mockReset().mockResolvedValue({ success: true, data: [] });
  });

  const editor = (field: string) =>
    screen.getByLabelText(enText('records.value.edit', { field }));

  it('select: picks an option, and the empty choice clears', async () => {
    const { rerender } = render(
      <RecordValueCell
        attribute={TIER}
        contactId="c1"
        value={null}
        onSet={onSet}
      />
    );
    fireEvent.change(editor('Tier'), { target: { value: 'optA' } });
    await waitFor(() => expect(onSet).toHaveBeenCalledWith('optA'));
    // The table re-reads values after a write; the cell then holds optA.
    rerender(
      <RecordValueCell
        attribute={TIER}
        contactId="c1"
        value="optA"
        onSet={onSet}
      />
    );
    fireEvent.change(editor('Tier'), { target: { value: '' } });
    await waitFor(() => expect(onSet).toHaveBeenLastCalledWith(null));
  });

  it('number: commits on blur, blank clears, unchanged does nothing', async () => {
    render(
      <RecordValueCell
        attribute={SCORE}
        contactId="c1"
        value={3}
        onSet={onSet}
      />
    );
    fireEvent.blur(editor('Score'));
    expect(onSet).not.toHaveBeenCalled();
    fireEvent.change(editor('Score'), { target: { value: '7.5' } });
    fireEvent.blur(editor('Score'));
    await waitFor(() => expect(onSet).toHaveBeenCalledWith(7.5));
    fireEvent.change(editor('Score'), { target: { value: '' } });
    fireEvent.keyDown(editor('Score'), { key: 'Enter' });
    await waitFor(() => expect(onSet).toHaveBeenLastCalledWith(null));
  });

  it('text and date: commit their string value', async () => {
    const { unmount } = render(
      <RecordValueCell
        attribute={NOTES}
        contactId="c1"
        value="old"
        onSet={onSet}
      />
    );
    fireEvent.change(editor('Notes'), { target: { value: 'Met at PyCon' } });
    fireEvent.blur(editor('Notes'));
    await waitFor(() => expect(onSet).toHaveBeenCalledWith('Met at PyCon'));
    unmount();
    render(
      <RecordValueCell
        attribute={SINCE}
        contactId="c1"
        value={null}
        onSet={onSet}
      />
    );
    fireEvent.change(editor('Since'), { target: { value: '2024-02-29' } });
    fireEvent.blur(editor('Since'));
    await waitFor(() => expect(onSet).toHaveBeenLastCalledWith('2024-02-29'));
  });

  it('shows the save error inline', async () => {
    onSet.mockRejectedValue(
      new Error('Invalid value for attribute: expected a finite number')
    );
    render(
      <RecordValueCell
        attribute={TIER}
        contactId="c1"
        value={null}
        onSet={onSet}
      />
    );
    fireEvent.change(editor('Tier'), { target: { value: 'optB' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'expected a finite number'
    );
  });

  it('opens the history with option titles, newest first', async () => {
    historyMock.mockResolvedValue({
      success: true,
      data: [
        {
          id: 'h2',
          entityId: 'c1',
          observedAt: '2026-10-18T10:00:00.000Z',
          field: 'attr:tier',
          listId: null,
          oldValue: 'optA',
          newValue: 'optB',
          source: 'user',
        },
        {
          id: 'h1',
          entityId: 'c1',
          observedAt: '2026-10-17T10:00:00.000Z',
          field: 'attr:tier',
          listId: null,
          oldValue: null,
          newValue: 'optA',
          source: 'user',
        },
      ],
    });
    render(
      <RecordValueCell
        attribute={TIER}
        contactId="c1"
        value="optB"
        onSet={onSet}
      />
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: enText('records.value.history', { field: 'Tier' }),
      })
    );
    const dialog = await screen.findByRole('dialog', {
      name: enText('records.value.history', { field: 'Tier' }),
    });
    await waitFor(() =>
      expect(within(dialog).getAllByRole('listitem')).toHaveLength(2)
    );
    const items = within(dialog).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('A → B');
    expect(items[1]).toHaveTextContent(
      `${enText('records.value.cleared')} → A`
    );
    expect(historyMock).toHaveBeenCalledWith({
      entityId: 'c1',
      field: 'attr:tier',
    });
  });

  it('says so when a field has no history', async () => {
    render(
      <RecordValueCell
        attribute={SCORE}
        contactId="c1"
        value={null}
        onSet={onSet}
      />
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: enText('records.value.history', { field: 'Score' }),
      })
    );
    expect(
      await screen.findByText(enText('records.value.noHistory'))
    ).toBeInTheDocument();
  });
});
