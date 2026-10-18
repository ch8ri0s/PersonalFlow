// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 11-3: the contact page's Activity tab. The timeline IPC client is
 * mocked; every assertion is on what the user sees or can press.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
  within,
} from '@testing-library/react';
import type {
  TimelineEvent,
  TimelinePage,
} from '../../../../../src/renderer/src/ipc/operations/timelineOperations';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  subscribe: vi.fn(),
  changeListener: null as
    null | ((changes: Array<{ entityId: string }>) => void),
}));

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  timelineClient: { get: mocks.get },
}));

vi.mock('../../../../../src/renderer/src/services/UnifiedDataService', () => ({
  dataService: {
    subscribe: (
      _type: string,
      cb: (changes: Array<{ entityId: string }>) => void
    ) => {
      mocks.subscribe(_type);
      mocks.changeListener = cb;
      return () => {
        mocks.changeListener = null;
      };
    },
  },
}));

import { ContactActivityTab } from '../../../../../src/renderer/src/components/ContactDetail/tabs/ContactActivityTab';

const ok = (events: TimelineEvent[], nextCursor: string | null = null) => ({
  success: true,
  data: { events, nextCursor } satisfies TimelinePage,
});

const email: TimelineEvent = {
  id: 'i1',
  kind: 'interaction',
  occurredAt: '2026-03-10T10:00:00.000Z',
  data: { interactionType: 'email', source: 'gmail' },
};
const meeting: TimelineEvent = {
  id: 'm1',
  kind: 'meeting',
  occurredAt: '2026-03-02T10:00:00.000Z',
  data: { meetingId: 'm1', title: 'Kickoff', isCancelled: true },
};
const note: TimelineEvent = {
  id: 'n1',
  kind: 'note',
  occurredAt: '2026-01-20T10:00:00.000Z',
  data: { noteId: 'n1', title: 'Lunch recap' },
};
const fieldUpdate: TimelineEvent = {
  id: 'o1',
  kind: 'field_update',
  occurredAt: '2025-12-05T10:00:00.000Z',
  data: {
    field: 'title',
    oldValue: 'CTO',
    newValue: null,
    source: 'user',
    listId: null,
  },
};
const merge: TimelineEvent = {
  id: 'g1',
  kind: 'merge',
  occurredAt: '2025-11-05T10:00:00.000Z',
  data: {
    mergeId: 'g1',
    mergedCount: 2,
    sourceEntityNames: ['Ada L.', 'A. Lovelace'],
    mergedBy: 'user',
    strategy: 'manual',
    isUndone: true,
  },
};

const notes = [
  { id: 'n1', content: 'We discussed the analytical engine.', createdAt: '' },
];

function renderTab(isActive = true) {
  return render(
    <ContactActivityTab contactId="c1" isActive={isActive} notes={notes} />
  );
}

describe('ContactActivityTab (Story 11-3)', () => {
  beforeEach(() => {
    mocks.get.mockReset();
    mocks.subscribe.mockReset();
    mocks.changeListener = null;
  });

  it('does not fetch until the tab is active', async () => {
    mocks.get.mockResolvedValue(ok([]));
    const { rerender } = renderTab(false);
    expect(mocks.get).not.toHaveBeenCalled();
    rerender(<ContactActivityTab contactId="c1" isActive notes={notes} />);
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(1));
  });

  it('shows each kind distinguished, with month markers (AC-015)', async () => {
    mocks.get.mockResolvedValue(ok([email, meeting, note, fieldUpdate, merge]));
    renderTab();

    expect(await screen.findByText('Email')).toBeTruthy();
    expect(screen.getByText('Meeting: Kickoff')).toBeTruthy();
    expect(screen.getByText('Cancelled')).toBeTruthy();
    expect(screen.getByText('Note: Lunch recap')).toBeTruthy();
    expect(screen.getByText('title changed from CTO to —')).toBeTruthy();
    expect(
      screen.getByText('Merged 2 records: Ada L., A. Lovelace')
    ).toBeTruthy();
    expect(screen.getByText('Undone')).toBeTruthy();

    const markers = screen
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent);
    expect(markers).toEqual([
      'March 2026',
      'January 2026',
      'December 2025',
      'November 2025',
    ]);
    expect(mocks.get).toHaveBeenCalledWith({
      entityId: 'c1',
      kinds: ['interaction', 'meeting', 'note', 'field_update', 'merge'],
      limit: 25,
    });
  });

  it('groups the kind toggles under one named group', async () => {
    mocks.get.mockResolvedValue(ok([email]));
    renderTab();
    const group = await screen.findByRole('group', { name: 'Activity types' });
    expect(within(group).getByRole('button', { name: 'Notes' })).toBeTruthy();
  });

  it('toggles a kind with an aria-pressed button and refetches (AC-014)', async () => {
    mocks.get.mockResolvedValue(ok([email]));
    renderTab();
    await screen.findByText('Email');

    const notesToggle = screen.getByRole('button', {
      name: 'Notes',
      pressed: true,
    });
    mocks.get.mockResolvedValue(ok([]));
    fireEvent.click(notesToggle);

    expect(
      screen.getByRole('button', { name: 'Notes', pressed: false })
    ).toBeTruthy();
    await waitFor(() =>
      expect(mocks.get).toHaveBeenLastCalledWith({
        entityId: 'c1',
        kinds: ['interaction', 'meeting', 'field_update', 'merge'],
        limit: 25,
      })
    );
    expect(await screen.findByText('No activity yet.')).toBeTruthy();
  });

  it('shows a hint and does not fetch when every kind is off', async () => {
    mocks.get.mockResolvedValue(ok([]));
    renderTab();
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(1));
    for (const name of [
      'Emails & calendar',
      'Meetings',
      'Notes',
      'Field changes',
      'Merges',
    ]) {
      fireEvent.click(screen.getByRole('button', { name }));
    }
    expect(
      await screen.findByText('Select at least one activity type.')
    ).toBeTruthy();
    expect(mocks.get).toHaveBeenCalledTimes(5);
  });

  it('loads the next page while a cursor remains (AC-016)', async () => {
    mocks.get.mockResolvedValueOnce(ok([email], 'cur-1'));
    renderTab();
    await screen.findByText('Email');

    mocks.get.mockResolvedValueOnce(ok([merge]));
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));

    expect(
      await screen.findByText('Merged 2 records: Ada L., A. Lovelace')
    ).toBeTruthy();
    expect(screen.getByText('Email')).toBeTruthy();
    expect(mocks.get).toHaveBeenLastCalledWith(
      expect.objectContaining({ beforeCursor: 'cur-1' })
    );
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('expands a note to its full text (AC-017)', async () => {
    mocks.get.mockResolvedValue(ok([note]));
    renderTab();
    const toggle = await screen.findByRole('button', {
      name: 'Note: Lunch recap',
    });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(
      screen.queryByText('We discussed the analytical engine.')
    ).toBeNull();

    fireEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(
      screen.getByText('We discussed the analytical engine.')
    ).toBeTruthy();
  });

  it('says so when a note is not loaded', async () => {
    mocks.get.mockResolvedValue(
      ok([{ ...note, id: 'n2', data: { noteId: 'n2', title: null } }])
    );
    renderTab();
    fireEvent.click(await screen.findByRole('button', { name: 'Note' }));
    expect(screen.getByText('This note is no longer available.')).toBeTruthy();
  });

  it('shows an error state when the fetch fails', async () => {
    mocks.get.mockResolvedValue({ success: false, error: 'boom' });
    renderTab();
    expect(await screen.findByText('Could not load activity.')).toBeTruthy();
  });

  it('refetches when this contact changes, ignoring other contacts', async () => {
    mocks.get.mockResolvedValue(ok([email]));
    renderTab();
    await screen.findByText('Email');
    expect(mocks.subscribe).toHaveBeenCalledWith('contact');

    act(() => mocks.changeListener?.([{ entityId: 'someone-else' }]));
    expect(mocks.get).toHaveBeenCalledTimes(1);

    act(() => mocks.changeListener?.([{ entityId: 'c1' }]));
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(2));
  });
});
