// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 95.2 — the Add relationship dialog ignores a save that settles after
 * it was closed: a late success does not close the reopened dialog, and a
 * late failure (or throw) shows no error on it.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';

const mocks = vi.hoisted(() => ({ fullText: vi.fn() }));

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  searchClient: { fullText: mocks.fullText },
}));

import { AddRelationshipDialog } from '../../../../../src/renderer/src/components/ContactDetail/relationships/AddRelationshipDialog';
import type { AddRelationResult } from '../../../../../src/renderer/src/components/ContactDetail/relationships/useContactRelationships';

const A = 'contact-a';

interface Pending {
  resolve: (value: AddRelationResult) => void;
  reject: (reason: unknown) => void;
}

function setup() {
  const onOpenChange = vi.fn();
  const pending: Pending = { resolve: () => {}, reject: () => {} };
  const onAdd = vi.fn(
    () =>
      new Promise<AddRelationResult>((resolve, reject) => {
        pending.resolve = resolve;
        pending.reject = reject;
      })
  );
  const ui = (open: boolean) => (
    <AddRelationshipDialog
      open={open}
      onOpenChange={onOpenChange}
      contactId={A}
      contactName="Ana Ruiz"
      onAdd={onAdd}
    />
  );
  const view = render(ui(true));
  return {
    onOpenChange,
    onAdd,
    pending,
    rerender: (open: boolean) => view.rerender(ui(open)),
  };
}

async function startSave(): Promise<void> {
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Contact'), {
    target: { value: 'Be' },
  });
  fireEvent.click(
    await within(dialog).findByRole('button', { name: 'Ben Ortiz' })
  );
  fireEvent.keyDown(
    within(dialog).getByRole('combobox', { name: 'Relationship type' }),
    { key: 'Enter' }
  );
  fireEvent.click(screen.getByRole('option', { name: 'mentored by' }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
}

/** Close the dialog while the save runs, then open it again. */
async function closeAndReopen(rerender: (open: boolean) => void) {
  rerender(false);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  rerender(true);
  return screen.findByRole('dialog');
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fullText.mockResolvedValue({
    success: true,
    data: [{ id: 'contact-b', type: 'Contact', name: 'Ben Ortiz' }],
  });
});

describe('AddRelationshipDialog — a save that settles after close', () => {
  it('a late success does not close the reopened dialog', async () => {
    const { onOpenChange, onAdd, pending, rerender } = setup();
    await startSave();
    await waitFor(() =>
      expect(onAdd).toHaveBeenCalledWith('contact-b', 'mentored_by')
    );

    const dialog = await closeAndReopen(rerender);
    await act(async () => pending.resolve({ ok: true }));

    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBe(dialog);
    // The reopened dialog is fresh: nothing picked, so Add waits.
    expect(within(dialog).getByRole('button', { name: 'Add' })).toBeDisabled();
  });

  it('a late failure shows no error on the reopened dialog', async () => {
    const { onAdd, pending, rerender } = setup();
    await startSave();
    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));

    const dialog = await closeAndReopen(rerender);
    await act(async () => pending.resolve({ ok: false, duplicate: null }));

    expect(within(dialog).queryByTestId('add-relationship-error')).toBeNull();
    // Not stuck on "Adding…" either.
    expect(
      within(dialog).queryByRole('button', { name: 'Adding…' })
    ).toBeNull();
  });

  it('a late throw shows no error on the reopened dialog', async () => {
    const { onAdd, pending, rerender } = setup();
    await startSave();
    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));

    const dialog = await closeAndReopen(rerender);
    await act(async () => pending.reject(new Error('ipc down')));

    expect(within(dialog).queryByTestId('add-relationship-error')).toBeNull();
  });

  it('a save that throws while open shows the translated error', async () => {
    const { onOpenChange, pending } = setup();
    await startSave();

    await act(async () => pending.reject(new Error('ipc down')));

    expect(
      await screen.findByTestId('add-relationship-error')
    ).toHaveTextContent('Could not add the relationship');
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
