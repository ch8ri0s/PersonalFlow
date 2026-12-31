// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 95.3 — the "I know them" switch in the contact header: shows the
 * stored state, toggles through the typed client, rereads on a matching
 * `kg:change`, and on a failed save shows a translated toast and moves back.
 * A failed read says so; a save in flight keeps the switch enabled (busy).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({
  getKnownPersonally: vi.fn(),
  setKnownPersonally: vi.fn(),
  toastError: vi.fn(),
  changeListener: null as
    | null
    | ((
        changes: Array<{
          entityId: string;
          entityIds?: string[];
          operation: string;
        }>
      ) => void),
}));

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  kgRelationClient: {
    getKnownPersonally: mocks.getKnownPersonally,
    setKnownPersonally: mocks.setKnownPersonally,
  },
}));
vi.mock('../../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: mocks.toastError }),
}));
vi.mock('../../../../../src/renderer/src/services/UnifiedDataService', () => ({
  dataService: {
    subscribe: (_type: string, cb: typeof mocks.changeListener) => {
      mocks.changeListener = cb;
      return () => {
        mocks.changeListener = null;
      };
    },
  },
}));

import { KnowPersonallySwitch } from '../../../../../src/renderer/src/components/ContactDetail/knowPersonally/KnowPersonallySwitch';
import { RECORD_REFRESH_DEBOUNCE_MS } from '../../../../../src/renderer/src/hooks/domain/useRecordChangeRefresh';

const A = 'contact-a';

function stored(known: boolean) {
  return {
    success: true,
    data: { contactId: A, knownPersonally: known },
  };
}

async function findSwitch(): Promise<HTMLElement> {
  const control = await screen.findByRole('switch', { name: 'I know them' });
  await waitFor(() => expect(control).not.toBeDisabled());
  return control;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.changeListener = null;
  mocks.getKnownPersonally.mockResolvedValue(stored(false));
  mocks.setKnownPersonally.mockImplementation(
    async ({ known }: { known: boolean }) => stored(known)
  );
});

afterEach(() => {
  vi.useRealTimers();
});

describe('KnowPersonallySwitch (Story 95.3)', () => {
  it('shows on for a marked contact, read from the database', async () => {
    mocks.getKnownPersonally.mockResolvedValue(stored(true));
    render(<KnowPersonallySwitch contactId={A} />);

    const control = await findSwitch();
    await waitFor(() =>
      expect(control).toHaveAttribute('aria-checked', 'true')
    );
    expect(mocks.getKnownPersonally).toHaveBeenCalledWith({ contactId: A });
  });

  it('is labelled and off for an unmarked contact', async () => {
    render(<KnowPersonallySwitch contactId={A} />);
    const control = await findSwitch();
    expect(control).toHaveAttribute('aria-checked', 'false');
  });

  it('switches on and off through the typed client', async () => {
    render(<KnowPersonallySwitch contactId={A} />);
    const control = await findSwitch();

    fireEvent.click(control);
    await waitFor(() =>
      expect(control).toHaveAttribute('aria-checked', 'true')
    );
    expect(mocks.setKnownPersonally).toHaveBeenLastCalledWith({
      contactId: A,
      known: true,
    });

    await waitFor(() =>
      expect(control).not.toHaveAttribute('aria-busy', 'true')
    );
    fireEvent.click(control);
    await waitFor(() =>
      expect(control).toHaveAttribute('aria-checked', 'false')
    );
    expect(mocks.setKnownPersonally).toHaveBeenLastCalledWith({
      contactId: A,
      known: false,
    });
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it('is a focusable switch button, so Space toggles it', async () => {
    render(<KnowPersonallySwitch contactId={A} />);
    const control = await findSwitch();
    // Radix renders a native <button role="switch">: Tab reaches it and
    // Space activates it as a click.
    expect(control.tagName).toBe('BUTTON');
    control.focus();
    expect(document.activeElement).toBe(control);
  });

  it('Tab reaches the switch and Space turns it on', async () => {
    const user = userEvent.setup();
    render(<KnowPersonallySwitch contactId={A} />);
    const control = await findSwitch();

    await user.tab();
    expect(document.activeElement).toBe(control);
    await user.keyboard(' ');

    await waitFor(() =>
      expect(control).toHaveAttribute('aria-checked', 'true')
    );
    expect(mocks.setKnownPersonally).toHaveBeenCalledWith({
      contactId: A,
      known: true,
    });
  });

  it('moves back and shows a translated toast when the save fails', async () => {
    mocks.setKnownPersonally.mockResolvedValue({
      success: false,
      error: 'Relation refused',
    });
    render(<KnowPersonallySwitch contactId={A} />);
    const control = await findSwitch();

    fireEvent.click(control);

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(
        'Could not update "I know them"'
      )
    );
    expect(control).toHaveAttribute('aria-checked', 'false');
  });

  it('moves back when the client throws', async () => {
    mocks.setKnownPersonally.mockRejectedValue(new Error('ipc down'));
    render(<KnowPersonallySwitch contactId={A} />);
    const control = await findSwitch();

    fireEvent.click(control);

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1));
    expect(control).toHaveAttribute('aria-checked', 'false');
  });

  it('stays enabled and busy while a save is in flight, and ignores a second toggle', async () => {
    let settle: (value: unknown) => void = () => {};
    mocks.setKnownPersonally.mockImplementation(
      () => new Promise((resolve) => (settle = resolve))
    );
    render(<KnowPersonallySwitch contactId={A} />);
    const control = await findSwitch();
    control.focus();

    fireEvent.click(control);
    await waitFor(() => expect(control).toHaveAttribute('aria-busy', 'true'));
    // Still enabled, so focus is not dropped to the page.
    expect(control).not.toBeDisabled();
    expect(document.activeElement).toBe(control);
    expect(control).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(control);
    expect(mocks.setKnownPersonally).toHaveBeenCalledTimes(1);
    expect(control).toHaveAttribute('aria-checked', 'true');

    await act(async () => settle(stored(true)));
    await waitFor(() => expect(control).toHaveAttribute('aria-busy', 'false'));
    expect(control).toHaveAttribute('aria-checked', 'true');
    expect(document.activeElement).toBe(control);
  });

  it('a save that fails after moving to another contact leaves that contact alone', async () => {
    const B = 'contact-b';
    let settle: (value: unknown) => void = () => {};
    mocks.setKnownPersonally.mockImplementation(
      () => new Promise((resolve) => (settle = resolve))
    );
    mocks.getKnownPersonally.mockImplementation(
      async ({ contactId }: { contactId: string }) => ({
        success: true,
        data: { contactId, knownPersonally: contactId === B },
      })
    );
    const { rerender } = render(<KnowPersonallySwitch contactId={A} />);
    fireEvent.click(await findSwitch());

    rerender(<KnowPersonallySwitch contactId={B} />);
    const control = await findSwitch();
    await waitFor(() =>
      expect(control).toHaveAttribute('aria-checked', 'true')
    );

    await act(async () => settle({ success: false, error: 'boom' }));

    expect(control).toHaveAttribute('aria-checked', 'true');
    expect(control).not.toBeDisabled();
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it('stays disabled and says so when the state cannot be read', async () => {
    mocks.getKnownPersonally.mockResolvedValue({
      success: false,
      error: 'boom',
    });
    render(<KnowPersonallySwitch contactId={A} />);
    const control = await screen.findByRole('switch', { name: 'I know them' });

    const message = await screen.findByTestId('know-personally-load-error');
    expect(message).toHaveTextContent('Could not load "I know them"');
    expect(control).toBeDisabled();
    expect(control).toHaveAccessibleDescription('Could not load "I know them"');
  });

  it('says nothing about a failed read while the state loads', async () => {
    mocks.getKnownPersonally.mockReturnValue(new Promise(() => {}));
    render(<KnowPersonallySwitch contactId={A} />);
    const control = await screen.findByRole('switch', { name: 'I know them' });
    expect(control).toBeDisabled();
    expect(screen.queryByTestId('know-personally-load-error')).toBeNull();
  });

  it('shows the read failure when the client throws, and clears it on a reread', async () => {
    mocks.getKnownPersonally.mockRejectedValueOnce(new Error('ipc down'));
    render(<KnowPersonallySwitch contactId={A} />);
    await screen.findByTestId('know-personally-load-error');

    mocks.getKnownPersonally.mockResolvedValue(stored(true));
    vi.useFakeTimers();
    act(() => {
      mocks.changeListener?.([{ entityId: A, operation: 'updated' }]);
      vi.advanceTimersByTime(RECORD_REFRESH_DEBOUNCE_MS + 10);
    });
    vi.useRealTimers();

    const control = await findSwitch();
    expect(control).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByTestId('know-personally-load-error')).toBeNull();
  });

  it('rereads on a kg:change that touches this contact, not on others', async () => {
    render(<KnowPersonallySwitch contactId={A} />);
    const control = await findSwitch();
    mocks.getKnownPersonally.mockResolvedValue(stored(true));
    vi.useFakeTimers();

    act(() => {
      mocks.changeListener?.([
        { entityId: 'someone-else', operation: 'updated' },
      ]);
      vi.advanceTimersByTime(RECORD_REFRESH_DEBOUNCE_MS + 10);
    });
    expect(mocks.getKnownPersonally).toHaveBeenCalledTimes(1);

    act(() => {
      mocks.changeListener?.([
        { entityId: 'me', entityIds: ['me', A], operation: 'updated' },
      ]);
      vi.advanceTimersByTime(RECORD_REFRESH_DEBOUNCE_MS + 10);
    });
    expect(mocks.getKnownPersonally).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
    await waitFor(() =>
      expect(control).toHaveAttribute('aria-checked', 'true')
    );
  });

  it('a kg:change refresh during a save never overwrites the switch, and rereads after it', async () => {
    render(<KnowPersonallySwitch contactId={A} />);
    const control = await findSwitch();
    let settle: (value: unknown) => void = () => {};
    mocks.setKnownPersonally.mockImplementation(
      () => new Promise((resolve) => (settle = resolve))
    );
    // A stale read: the database still says "off" while the save runs.
    mocks.getKnownPersonally.mockResolvedValue(stored(false));

    fireEvent.click(control);
    await waitFor(() =>
      expect(control).toHaveAttribute('aria-checked', 'true')
    );
    vi.useFakeTimers();
    act(() => {
      mocks.changeListener?.([
        { entityId: 'me', entityIds: ['me', A], operation: 'updated' },
      ]);
      vi.advanceTimersByTime(RECORD_REFRESH_DEBOUNCE_MS + 10);
    });
    vi.useRealTimers();
    expect(mocks.getKnownPersonally).toHaveBeenCalledTimes(1);
    expect(control).toHaveAttribute('aria-checked', 'true');

    mocks.getKnownPersonally.mockResolvedValue(stored(true));
    await act(async () => settle(stored(true)));

    await waitFor(() =>
      expect(mocks.getKnownPersonally).toHaveBeenCalledTimes(2)
    );
    expect(control).toHaveAttribute('aria-checked', 'true');
  });
});
