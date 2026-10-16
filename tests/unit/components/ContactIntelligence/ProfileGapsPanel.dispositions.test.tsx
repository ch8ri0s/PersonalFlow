// SPDX-License-Identifier: EUPL-1.2
/**
 * ProfileGapsPanel — Story 49.4 (AC10, AC13): dismiss, snooze and undo
 * controls, the failed-write state, the hidden-gap states and the
 * disposition-aware live-region text. `useProfileGaps` is mocked so each
 * state renders directly; the real `useGapDispositions` runs against a mocked
 * typed client.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  GapSignalView,
  GapType,
} from '../../../../src/renderer/src/ipc/operations/intelligenceOperations';
import type { UseProfileGapsResult } from '../../../../src/renderer/src/components/ContactIntelligence/hooks/useProfileGaps';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const parts = [opts?.gap, opts?.count].filter((v) => v !== undefined);
      return parts.length > 0 ? `${key}(${parts.join(',')})` : key;
    },
  }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

const { hookState, mockGapDisposition } = vi.hoisted(() => ({
  hookState: { current: null as unknown as UseProfileGapsResult },
  mockGapDisposition: vi.fn(),
}));

vi.mock(
  '../../../../src/renderer/src/components/ContactIntelligence/hooks/useProfileGaps',
  () => ({ useProfileGaps: () => hookState.current })
);

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  intelligenceDirectClient: { gapDisposition: mockGapDisposition },
}));

import {
  ProfileGapsPanel,
  type ProfileGapActions,
} from '../../../../src/renderer/src/components/ContactIntelligence/ProfileGapsPanel';

const gap = (gapType: GapType): GapSignalView => ({
  entityId: 'c1',
  gapType,
  severity: 'low',
  description: 'backend',
  recommendedAction: 'backend',
  confidence: 1,
  daysSince: null,
});

function setHook(partial: Partial<UseProfileGapsResult> = {}) {
  hookState.current = {
    gaps: [gap('missing_email'), gap('missing_phone')],
    hiddenCount: 0,
    status: 'ready',
    error: null,
    refreshError: null,
    refetch: vi.fn(),
    announcement: null,
    markDisposition: vi.fn(),
    settleDisposition: vi.fn(),
    ...partial,
  };
}

function actions(): ProfileGapActions {
  return {
    onEditContactField: vi.fn(),
    onLinkCompany: vi.fn(),
    onAddRole: vi.fn(),
    onLogInteraction: vi.fn(),
    onActionCompleted: vi.fn(),
    refreshKey: 0,
    gapMemory: { read: vi.fn(() => null), write: vi.fn() },
    registerFocusFallback: vi.fn(),
  };
}

const renderPanel = (contactId = 'c1') =>
  render(<ProfileGapsPanel contactId={contactId} actions={actions()} />);

beforeEach(() => {
  mockGapDisposition.mockReset();
  mockGapDisposition.mockResolvedValue({ success: true, data: {} });
  setHook();
});

describe('ProfileGapsPanel — dismiss and snooze controls (AC10)', () => {
  it('labels the icon-only controls per gap', () => {
    renderPanel();
    const item = screen.getByTestId('profile-gap-missing_email');
    expect(
      within(item).getByRole('button', {
        name: 'gaps.disposition.dismiss(gaps.missing_email.label)',
      })
    ).toBeInTheDocument();
    expect(
      within(item).getByRole('button', {
        name: 'gaps.disposition.snooze(gaps.missing_email.label)',
      })
    ).toBeInTheDocument();
  });

  it('dismisses through the client, then refetches and offers Undo', async () => {
    const user = userEvent.setup();
    renderPanel();

    await user.click(screen.getByTestId('profile-gap-missing_email-dismiss'));

    expect(mockGapDisposition).toHaveBeenCalledWith({
      entityId: 'c1',
      gapType: 'missing_email',
      action: 'dismiss',
    });
    expect(hookState.current.markDisposition).toHaveBeenCalledWith('dismiss');
    await waitFor(() =>
      expect(hookState.current.settleDisposition).toHaveBeenCalled()
    );
    expect(screen.getByTestId('profile-gaps-undo-notice')).toHaveTextContent(
      'gaps.disposition.dismissedNotice(gaps.missing_email.label)'
    );
  });

  it('snoozes from the keyboard-operable menu with the chosen window', async () => {
    const user = userEvent.setup();
    renderPanel();

    screen.getByTestId('profile-gap-missing_phone-snooze').focus();
    await user.keyboard('{Enter}');
    await user.click(
      await screen.findByTestId('profile-gap-missing_phone-snooze-30')
    );

    expect(mockGapDisposition).toHaveBeenCalledWith({
      entityId: 'c1',
      gapType: 'missing_phone',
      action: 'snooze',
      snoozeDays: 30,
    });
    await waitFor(() =>
      expect(screen.getByTestId('profile-gaps-undo-notice')).toHaveTextContent(
        'gaps.disposition.snoozedNotice(gaps.missing_phone.label,30)'
      )
    );
  });

  it('offers 7, 30 and 90 days', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByTestId('profile-gap-missing_phone-snooze'));
    for (const days of [7, 30, 90]) {
      expect(
        await screen.findByTestId(`profile-gap-missing_phone-snooze-${days}`)
      ).toHaveTextContent(`gaps.disposition.snoozeDays(${days})`);
    }
  });

  it('labels Undo neutrally', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByTestId('profile-gap-missing_email-dismiss'));
    expect(
      await screen.findByRole('button', { name: 'gaps.disposition.undo' })
    ).toBe(screen.getByTestId('profile-gaps-undo'));
  });

  it('ignores a second write while one is in flight', async () => {
    let resolve!: (value: unknown) => void;
    mockGapDisposition.mockImplementationOnce(
      () => new Promise((r) => (resolve = r))
    );
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByTestId('profile-gap-missing_email-dismiss'));
    // Disabled controls swallow clicks; force the handler through the DOM.
    screen.getByTestId('profile-gap-missing_phone-dismiss').click();
    expect(mockGapDisposition).toHaveBeenCalledTimes(1);
    await act(async () => resolve({ success: true, data: {} }));
    expect(hookState.current.markDisposition).toHaveBeenCalledTimes(1);
  });

  it('undo clears the gap, hides the notice and keeps focus in the panel', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByTestId('profile-gap-missing_email-dismiss'));
    await user.click(await screen.findByTestId('profile-gaps-undo'));

    expect(mockGapDisposition).toHaveBeenLastCalledWith({
      entityId: 'c1',
      gapType: 'missing_email',
      action: 'clear',
    });
    expect(hookState.current.markDisposition).toHaveBeenLastCalledWith('clear');
    await waitFor(() =>
      expect(screen.queryByTestId('profile-gaps-undo-notice')).toBeNull()
    );
    expect(screen.getByTestId('profile-gaps-heading')).toHaveFocus();
  });

  it('closes the undo notice without writing', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByTestId('profile-gap-missing_email-dismiss'));
    await user.click(await screen.findByTestId('profile-gaps-undo-close'));
    expect(screen.queryByTestId('profile-gaps-undo-notice')).toBeNull();
    expect(mockGapDisposition).toHaveBeenCalledTimes(1);
  });
});

describe('ProfileGapsPanel — failed disposition write (AC10)', () => {
  it.each([
    ['a failed result', () => ({ success: false, error: 'boom' })],
    [
      'a thrown invoke',
      () => {
        throw new Error('ipc down');
      },
    ],
  ])(
    'keeps the gap, shows an error and does not refetch on %s',
    async (_label, impl) => {
      mockGapDisposition.mockImplementation(async () => impl());
      const user = userEvent.setup();
      renderPanel();

      await user.click(screen.getByTestId('profile-gap-missing_email-dismiss'));

      expect(
        await screen.findByTestId('profile-gaps-disposition-error')
      ).toHaveTextContent(
        'gaps.disposition.error.dismiss(gaps.missing_email.label)'
      );
      expect(
        screen.getByTestId('profile-gap-missing_email')
      ).toBeInTheDocument();
      expect(hookState.current.markDisposition).toHaveBeenLastCalledWith(null);
      expect(hookState.current.settleDisposition).not.toHaveBeenCalled();
      expect(screen.queryByTestId('profile-gaps-undo-notice')).toBeNull();
    }
  );

  it('keeps Undo available after a failed undo', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByTestId('profile-gap-missing_email-dismiss'));
    mockGapDisposition.mockResolvedValueOnce({ success: false, error: 'x' });
    await user.click(await screen.findByTestId('profile-gaps-undo'));

    expect(
      await screen.findByTestId('profile-gaps-disposition-error')
    ).toHaveTextContent(
      'gaps.disposition.error.clear(gaps.missing_email.label)'
    );
    expect(screen.getByTestId('profile-gaps-undo')).toBeInTheDocument();
  });

  it('drops a write result that lands after switching contact', async () => {
    let resolve!: (value: unknown) => void;
    mockGapDisposition.mockImplementation(
      () => new Promise((r) => (resolve = r))
    );
    const user = userEvent.setup();
    const { rerender } = renderPanel('c1');
    await user.click(screen.getByTestId('profile-gap-missing_email-dismiss'));
    // Every gap's controls wait for the write in flight.
    for (const id of [
      'profile-gap-missing_email-dismiss',
      'profile-gap-missing_email-snooze',
      'profile-gap-missing_phone-dismiss',
      'profile-gap-missing_phone-snooze',
    ]) {
      expect(screen.getByTestId(id)).toBeDisabled();
    }

    rerender(<ProfileGapsPanel contactId="c2" actions={actions()} />);
    await act(async () => {
      resolve({ success: true, data: {} });
    });
    expect(hookState.current.settleDisposition).not.toHaveBeenCalled();
    expect(screen.queryByTestId('profile-gaps-undo-notice')).toBeNull();
  });
});

describe('ProfileGapsPanel — hidden gaps', () => {
  it('never claims a complete profile when every gap is hidden', () => {
    setHook({ gaps: [], hiddenCount: 3 });
    renderPanel();
    expect(screen.queryByTestId('profile-gaps-complete')).toBeNull();
    expect(screen.getByTestId('profile-gaps-all-hidden')).toHaveTextContent(
      'gaps.disposition.allHidden'
    );
    expect(screen.getByTestId('profile-gaps-hidden-count')).toHaveTextContent(
      'gaps.disposition.hidden(3)'
    );
  });

  it('counts hidden gaps under the open ones', () => {
    setHook({ hiddenCount: 1 });
    renderPanel();
    expect(screen.getByTestId('profile-gaps-hidden-count')).toHaveTextContent(
      'gaps.disposition.hidden(1)'
    );
  });

  it('shows no hidden count when nothing is hidden', () => {
    renderPanel();
    expect(screen.queryByTestId('profile-gaps-hidden-count')).toBeNull();
  });
});

describe('ProfileGapsPanel — live region names the disposition (AC10, AC13)', () => {
  it.each([
    ['dismiss', 'resolved', 'gaps.announce.dismissed'],
    ['snooze', 'resolved', 'gaps.announce.snoozed'],
    ['clear', 'appeared', 'gaps.announce.restored'],
    [undefined, 'resolved', 'gaps.announce.resolved'],
    [undefined, 'appeared', 'gaps.announce.appeared'],
  ] as const)('cause %s, %s → %s', async (cause, side, key) => {
    setHook({
      announcement: {
        appeared: side === 'appeared' ? ['orphan'] : [],
        resolved: side === 'resolved' ? ['orphan'] : [],
        sequence: 1,
        ...(cause && { cause }),
      },
    });
    renderPanel();
    await waitFor(() =>
      expect(screen.getByTestId('profile-gaps-live')).toHaveTextContent(
        `${key}(gaps.orphan.label)`
      )
    );
  });
});
