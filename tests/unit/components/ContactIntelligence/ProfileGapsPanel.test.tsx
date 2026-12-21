// SPDX-License-Identifier: EUPL-1.2
/**
 * ProfileGapsPanel — Story 49.3 (AC3–AC11).
 * The hook is mocked so each state can be rendered directly; its own
 * behavior is covered by useProfileGaps.test.ts.
 */
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  GapSignalView,
  GapType,
} from '../../../../src/renderer/src/ipc/operations/intelligenceOperations';
import type { UseProfileGapsResult } from '../../../../src/renderer/src/components/ContactIntelligence/hooks/useProfileGaps';

// Identity translator that also surfaces interpolation, so tests can tell
// which key rendered and with which daysSince / gap label. It records every
// key it is asked for (checked against the shipped locales below), and
// `i18nState.lang` switches to a new `t` identity, like a language change.
const { i18nState } = vi.hoisted(() => {
  const requested = new Set<string>();
  const translators = new Map<
    string,
    (key: string, opts?: Record<string, unknown>) => string
  >();
  const translatorFor = (lang: string) => {
    let t = translators.get(lang);
    if (!t) {
      const prefix = lang === 'en' ? '' : `${lang}:`;
      t = (key: string, opts?: Record<string, unknown>) => {
        requested.add(key);
        if (opts && 'gap' in opts)
          return `${prefix}${key}(${String(opts.gap)})`;
        if (opts && typeof opts.daysSince === 'number') {
          return `${prefix}${key}(${opts.daysSince})`;
        }
        return `${prefix}${key}`;
      };
      translators.set(lang, t);
    }
    return t;
  };
  return { i18nState: { lang: 'en', requested, translatorFor } };
});

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: i18nState.translatorFor(i18nState.lang) }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

const { hookState, mockUseProfileGaps } = vi.hoisted(() => {
  const hookState: { current: UseProfileGapsResult } = {
    current: {
      gaps: [],
      hiddenCount: 0,
      status: 'loading',
      error: null,
      refreshError: null,
      refetch: () => {},
      announcement: null,
      markDisposition: () => {},
      settleDisposition: () => {},
    },
  };
  return {
    hookState,
    mockUseProfileGaps: vi.fn(() => hookState.current),
  };
});

vi.mock(
  '../../../../src/renderer/src/components/ContactIntelligence/hooks/useProfileGaps',
  () => ({ useProfileGaps: mockUseProfileGaps })
);

import {
  ProfileGapsPanel,
  type ProfileGapActions,
} from '../../../../src/renderer/src/components/ContactIntelligence/ProfileGapsPanel';

const SEVERITY: Record<GapType, GapSignalView['severity']> = {
  orphan: 'high',
  missing_email: 'high',
  missing_company_relation: 'medium',
  incomplete_role: 'medium',
  stale_interaction: 'medium',
  missing_phone: 'low',
  missing_linkedin: 'low',
};

const ALL_TYPES = Object.keys(SEVERITY) as GapType[];

const gap = (
  gapType: GapType,
  overrides: Partial<GapSignalView> = {}
): GapSignalView => ({
  entityId: 'c1',
  gapType,
  severity: SEVERITY[gapType],
  description: `BACKEND DESCRIPTION ${gapType}`,
  recommendedAction: `BACKEND ACTION ${gapType}`,
  confidence: 1,
  daysSince: gapType === 'stale_interaction' ? 120 : null,
  ...overrides,
});

function makeActions(): ProfileGapActions {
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

function setHook(partial: Partial<UseProfileGapsResult>) {
  hookState.current = {
    gaps: [],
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

function renderPanel(actions = makeActions()) {
  const utils = render(<ProfileGapsPanel contactId="c1" actions={actions} />);
  return { ...utils, actions };
}

beforeEach(() => {
  mockUseProfileGaps.mockClear();
  i18nState.lang = 'en';
  setHook({});
});

describe('ProfileGapsPanel — items (AC3, AC4, AC10)', () => {
  it.each(ALL_TYPES)(
    'renders %s with its localized description, action and severity',
    (gapType) => {
      setHook({ gaps: [gap(gapType)] });
      renderPanel();

      const item = screen.getByTestId(`profile-gap-${gapType}`);
      const expectedDescription =
        gapType === 'stale_interaction'
          ? 'gaps.stale_interaction.description(120)'
          : `gaps.${gapType}.description`;
      expect(item).toHaveTextContent(expectedDescription);
      expect(
        within(item).getByRole('button', { name: `gaps.${gapType}.action` })
      ).toBeInTheDocument();
      expect(
        screen.getByTestId(`profile-gap-${gapType}-severity`)
      ).toHaveTextContent(`gaps.severity.${SEVERITY[gapType]}`);
    }
  );

  it('never renders the backend description or recommended action', () => {
    setHook({
      gaps: ALL_TYPES.filter((t) => t !== 'orphan').map((t) => gap(t)),
    });
    renderPanel();

    expect(document.body.textContent).not.toContain('BACKEND');
  });

  it('uses the "no recorded interaction" copy when daysSince is null', () => {
    setHook({ gaps: [gap('stale_interaction', { daysSince: null })] });
    renderPanel();

    expect(
      screen.getByTestId('profile-gap-stale_interaction')
    ).toHaveTextContent('gaps.stale_interaction.descriptionNever');
  });

  it('renders severity exactly as received, without recomputing it', () => {
    setHook({ gaps: [gap('missing_phone', { severity: 'high' })] });
    renderPanel();

    expect(
      screen.getByTestId('profile-gap-missing_phone-severity')
    ).toHaveTextContent('gaps.severity.high');
  });

  it('keeps the received order', () => {
    setHook({
      gaps: [
        gap('missing_phone'),
        gap('missing_email'),
        gap('stale_interaction'),
      ],
    });
    renderPanel();

    const items = within(screen.getByTestId('profile-gaps-list')).getAllByRole(
      'listitem'
    );
    expect(items.map((li) => li.dataset.testid)).toEqual([
      'profile-gap-missing_phone',
      'profile-gap-missing_email',
      'profile-gap-stale_interaction',
    ]);
  });

  it.each([
    ['missing_email', 'onEditContactField', 'email'],
    ['missing_phone', 'onEditContactField', 'phone'],
    ['missing_linkedin', 'onEditContactField', 'linkedinUrl'],
    ['missing_company_relation', 'onLinkCompany', undefined],
    ['incomplete_role', 'onAddRole', undefined],
    ['stale_interaction', 'onLogInteraction', undefined],
    ['orphan', 'onLinkCompany', undefined],
  ] as const)('%s opens %s', async (gapType, callback, arg) => {
    setHook({ gaps: [gap(gapType)] });
    const { actions } = renderPanel();

    await userEvent.click(screen.getByTestId(`profile-gap-${gapType}-action`));

    const fn = actions[callback] as ReturnType<typeof vi.fn>;
    expect(fn).toHaveBeenCalledTimes(1);
    if (arg) expect(fn).toHaveBeenCalledWith(arg);
  });
});

describe('ProfileGapsPanel — orphan grouping (AC5)', () => {
  it('nests the other gaps under the orphan item, each keeping its action', () => {
    setHook({
      gaps: [gap('orphan'), gap('missing_email'), gap('missing_phone')],
    });
    renderPanel();

    const list = screen.getByTestId('profile-gaps-list');
    const topLevel = Array.from(list.children);
    expect(topLevel).toHaveLength(1);
    expect(topLevel[0]).toHaveAttribute('data-testid', 'profile-gap-orphan');

    const nested = within(topLevel[0] as HTMLElement).getByTestId(
      'profile-gaps-nested'
    );
    expect(
      within(nested).getByTestId('profile-gap-missing_email-action')
    ).toBeInTheDocument();
    expect(
      within(nested).getByTestId('profile-gap-missing_phone-action')
    ).toBeInTheDocument();
  });
});

describe('ProfileGapsPanel — states (AC6, AC7)', () => {
  it('shows "Profile is complete" on an empty successful result', () => {
    setHook({ status: 'ready', gaps: [] });
    renderPanel();

    expect(screen.getByTestId('profile-gaps-complete')).toHaveTextContent(
      'gaps.empty'
    );
    expect(screen.queryByTestId('profile-gaps-list')).toBeNull();
  });

  it('shows loading, never the complete state, while in flight', () => {
    setHook({ status: 'loading', gaps: [] });
    renderPanel();

    expect(screen.getByTestId('profile-gaps-loading')).toHaveTextContent(
      'gaps.loading'
    );
    expect(screen.queryByTestId('profile-gaps-complete')).toBeNull();
    expect(document.body.textContent).not.toContain('gaps.empty');
  });

  it('shows an error with Retry calling refetch, never the complete state', async () => {
    const refetch = vi.fn();
    setHook({
      status: 'error',
      gaps: [],
      error: 'SERVICE_UNAVAILABLE',
      refetch,
    });
    renderPanel();

    expect(screen.getByTestId('profile-gaps-error')).toHaveTextContent(
      'gaps.error'
    );
    expect(screen.queryByTestId('profile-gaps-complete')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'gaps.retry' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('keeps the list with an inline, non-blocking hint and Retry when a refresh failed', async () => {
    const refetch = vi.fn();
    setHook({ gaps: [gap('missing_email'), gap('missing_phone')] });
    const { rerender, actions } = renderPanel();
    act(() => screen.getByTestId('profile-gap-missing_phone-action').focus());

    setHook({
      gaps: [gap('missing_email'), gap('missing_phone')],
      refreshError: 'Rate limit exceeded',
      refetch,
    });
    rerender(<ProfileGapsPanel contactId="c1" actions={actions} />);

    expect(screen.getByTestId('profile-gaps-refresh-error')).toHaveTextContent(
      'gaps.refreshError'
    );
    expect(screen.getByTestId('profile-gaps-list')).toBeInTheDocument();
    expect(screen.queryByTestId('profile-gaps-error')).toBeNull();
    expect(
      screen.getByTestId('profile-gap-missing_phone-action')
    ).toHaveFocus();

    await userEvent.click(screen.getByTestId('profile-gaps-refresh-retry'));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('announces the refresh hint politely', () => {
    setHook({ gaps: [gap('missing_email')], refreshError: 'x' });
    renderPanel();

    // An <output> element: implicit role "status", a polite live region.
    const hint = screen.getByTestId('profile-gaps-refresh-error');
    expect(hint.tagName).toBe('OUTPUT');
    expect(screen.getAllByRole('status')).toContain(hint);
  });

  it('moves focus to the heading when a successful refresh Retry removes the hint', () => {
    setHook({ gaps: [gap('missing_email')], refreshError: 'x' });
    const { rerender, actions } = renderPanel();
    act(() => screen.getByTestId('profile-gaps-refresh-retry').focus());

    setHook({ gaps: [gap('missing_email')], refreshError: null });
    rerender(<ProfileGapsPanel contactId="c1" actions={actions} />);

    expect(screen.getByTestId('profile-gaps-heading')).toHaveFocus();
  });

  it('moves focus to the heading when the error-state Retry unmounts', () => {
    setHook({ status: 'error', error: 'x' });
    const { rerender, actions } = renderPanel();
    act(() => screen.getByTestId('profile-gaps-retry').focus());

    setHook({ status: 'loading' });
    rerender(<ProfileGapsPanel contactId="c1" actions={actions} />);
    expect(screen.getByTestId('profile-gaps-heading')).toHaveFocus();

    setHook({ status: 'ready', gaps: [gap('missing_email')] });
    rerender(<ProfileGapsPanel contactId="c1" actions={actions} />);
    expect(screen.getByTestId('profile-gaps-heading')).toHaveFocus();
  });

  it('does not take focus when the Retry button was not focused', () => {
    setHook({ gaps: [gap('missing_email')], refreshError: 'x' });
    const { rerender, actions } = renderPanel();

    setHook({ gaps: [gap('missing_email')], refreshError: null });
    rerender(<ProfileGapsPanel contactId="c1" actions={actions} />);

    expect(document.body).toHaveFocus();
  });

  it('passes the host refreshKey and gap memory to the hook', () => {
    const actions = { ...makeActions(), refreshKey: 3 };
    renderPanel(actions);

    expect(mockUseProfileGaps).toHaveBeenCalledWith('c1', 3, actions.gapMemory);
  });
});

describe('ProfileGapsPanel — live region (AC8)', () => {
  it('is empty on first load', () => {
    setHook({ gaps: [gap('missing_email')] });
    renderPanel();

    const live = screen.getByTestId('profile-gaps-live');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveTextContent('');
  });

  it('announces only the resolved and appeared gaps', () => {
    setHook({
      gaps: [gap('missing_phone'), gap('missing_linkedin')],
      announcement: {
        appeared: ['missing_linkedin'],
        resolved: ['missing_email'],
        sequence: 1,
      },
    });
    renderPanel();

    const text = screen.getByTestId('profile-gaps-live').textContent ?? '';
    expect(text).toContain('gaps.announce.resolved(gaps.missing_email.label)');
    expect(text).toContain(
      'gaps.announce.appeared(gaps.missing_linkedin.label)'
    );
    expect(text).not.toContain('missing_phone');
  });
});

describe('ProfileGapsPanel — language change (AC8)', () => {
  it('does not re-announce an old delta when the translator changes', () => {
    const actions = makeActions();
    setHook({
      gaps: [gap('missing_phone')],
      announcement: { appeared: [], resolved: ['missing_email'], sequence: 1 },
    });
    const { rerender } = renderPanel(actions);
    const live = screen.getByTestId('profile-gaps-live');
    const node = live.firstChild;
    const text = live.textContent;

    i18nState.lang = 'fr';
    rerender(<ProfileGapsPanel contactId="c1" actions={actions} />);

    expect(live.firstChild).toBe(node);
    expect(live.textContent).toBe(text);
  });
});

describe('ProfileGapsPanel — repeated deltas (AC8)', () => {
  it('re-announces an identical consecutive delta as a new text node', () => {
    const delta = (sequence: number) => ({
      appeared: [] as GapType[],
      resolved: ['missing_email'] as GapType[],
      sequence,
    });
    const actions = makeActions();
    setHook({ gaps: [gap('missing_phone')], announcement: delta(1) });
    const { rerender } = renderPanel(actions);
    const firstNode = screen.getByTestId('profile-gaps-live').firstChild;

    setHook({ gaps: [gap('missing_phone')], announcement: delta(2) });
    rerender(<ProfileGapsPanel contactId="c1" actions={actions} />);

    const live = screen.getByTestId('profile-gaps-live');
    expect(live).toHaveTextContent(
      'gaps.announce.resolved(gaps.missing_email.label)'
    );
    expect(live.firstChild).not.toBe(firstNode);
  });
});

describe('ProfileGapsPanel — focus after a host dialog closes (AC11)', () => {
  function registeredFallback(actions: ProfileGapActions): () => void {
    const register = actions.registerFocusFallback as ReturnType<typeof vi.fn>;
    const fallback = register.mock.calls.at(-1)?.[0];
    expect(fallback).toBeTypeOf('function');
    return fallback;
  }

  it('hands the next action to the host when the gap resolved while a dialog held focus', () => {
    const actions = makeActions();
    const view = () => (
      <>
        <div role="dialog">
          <input data-testid="dialog-input" />
        </div>
        <ProfileGapsPanel contactId="c1" actions={actions} />
      </>
    );
    setHook({ gaps: [gap('missing_email'), gap('missing_phone')] });
    const { rerender } = render(view());
    act(() => screen.getByTestId('profile-gap-missing_email-action').focus());
    act(() => screen.getByTestId('dialog-input').focus()); // the dialog opens

    setHook({ gaps: [gap('missing_phone')] });
    rerender(view());
    expect(screen.getByTestId('dialog-input')).toHaveFocus(); // not stolen

    act(() => registeredFallback(actions)());
    expect(
      screen.getByTestId('profile-gap-missing_phone-action')
    ).toHaveFocus();
  });

  it("hands the same gap's new action to the host when it was reparented while a dialog held focus", () => {
    const actions = makeActions();
    const view = () => (
      <>
        <div role="dialog">
          <input data-testid="dialog-input" />
        </div>
        <ProfileGapsPanel contactId="c1" actions={actions} />
      </>
    );
    setHook({
      gaps: [gap('orphan'), gap('missing_email'), gap('missing_phone')],
    });
    const { rerender } = render(view());
    act(() => screen.getByTestId('profile-gap-missing_phone-action').focus());
    act(() => screen.getByTestId('dialog-input').focus());

    setHook({ gaps: [gap('missing_email'), gap('missing_phone')] });
    rerender(view());
    expect(screen.getByTestId('dialog-input')).toHaveFocus();

    act(() => registeredFallback(actions)());
    expect(
      screen.getByTestId('profile-gap-missing_phone-action')
    ).toHaveFocus();
  });

  it('leaves focus alone when a gap result already placed it inside the panel', () => {
    const actions = makeActions();
    setHook({ gaps: [gap('missing_email'), gap('missing_phone')] });
    renderPanel(actions);
    act(() => screen.getByTestId('profile-gap-missing_phone-action').focus());

    act(() => registeredFallback(actions)());

    expect(
      screen.getByTestId('profile-gap-missing_phone-action')
    ).toHaveFocus();
  });

  it('does not override focus already placed on the panel heading', () => {
    const actions = makeActions();
    const view = () => (
      <>
        <div role="dialog">
          <input data-testid="dialog-input" />
        </div>
        <ProfileGapsPanel contactId="c1" actions={actions} />
      </>
    );
    setHook({ gaps: [gap('missing_email'), gap('missing_phone')] });
    const { rerender } = render(view());
    act(() => screen.getByTestId('profile-gap-missing_email-action').focus());
    act(() => screen.getByTestId('dialog-input').focus());
    setHook({ gaps: [gap('missing_phone')] }); // owes focus to missing_phone
    rerender(view());
    act(() => screen.getByTestId('profile-gaps-heading').focus());

    act(() => registeredFallback(actions)());

    expect(screen.getByTestId('profile-gaps-heading')).toHaveFocus();
  });

  it('falls back to the heading when no gap is left', () => {
    const actions = makeActions();
    setHook({ gaps: [] });
    renderPanel(actions);

    act(() => registeredFallback(actions)());

    expect(screen.getByTestId('profile-gaps-heading')).toHaveFocus();
  });

  it('unregisters its fallback on unmount', () => {
    const actions = makeActions();
    const { unmount } = renderPanel(actions);

    unmount();

    expect(actions.registerFocusFallback).toHaveBeenLastCalledWith(null);
  });
});

describe('ProfileGapItem — accessible description', () => {
  it('describes the action by its gap text and its severity with priority context', () => {
    setHook({ gaps: [gap('missing_email')] });
    renderPanel();

    const action = screen.getByTestId('profile-gap-missing_email-action');
    const ids = (action.getAttribute('aria-describedby') ?? '').split(' ');
    expect(ids).toHaveLength(2);
    const [description, severity] = ids.map((id) =>
      document.getElementById(id)
    );
    expect(description).toHaveTextContent('gaps.missing_email.description');
    expect(severity).toBe(
      screen.getByTestId('profile-gap-missing_email-severity')
    );
    expect(severity).toHaveTextContent('gaps.severityAccessible.high');
  });

  it('keeps ids unique when two panels render in one document', () => {
    setHook({ gaps: [gap('missing_email')] });
    renderPanel();
    renderPanel();

    const actions = screen.getAllByTestId('profile-gap-missing_email-action');
    const described = actions.map((a) => a.getAttribute('aria-describedby'));
    expect(new Set(described).size).toBe(2);
    for (const id of described.join(' ').split(' ')) {
      expect(document.querySelectorAll(`[id="${id}"]`)).toHaveLength(1);
    }
  });
});

describe('ProfileGapsPanel — keyboard and semantics (AC11)', () => {
  it('ties the list to the panel heading', () => {
    setHook({ gaps: [gap('missing_email')] });
    renderPanel();

    const heading = screen.getByRole('heading', { name: 'gaps.panelTitle' });
    expect(screen.getByTestId('profile-gaps-list')).toHaveAttribute(
      'aria-labelledby',
      heading.id
    );
  });

  it('reaches every action by Tab in list order, orphan first, each followed by its dismiss and snooze controls', async () => {
    setHook({
      gaps: [gap('orphan'), gap('missing_email'), gap('missing_phone')],
    });
    renderPanel();
    const user = userEvent.setup();

    for (const type of ['orphan', 'missing_email', 'missing_phone']) {
      for (const control of ['action', 'dismiss', 'snooze']) {
        await user.tab();
        expect(
          screen.getByTestId(`profile-gap-${type}-${control}`)
        ).toHaveFocus();
      }
    }
  });

  it('moves focus to the next item when the focused gap resolves', () => {
    setHook({
      gaps: [
        gap('missing_email'),
        gap('missing_phone'),
        gap('missing_linkedin'),
      ],
    });
    const { rerender, actions } = renderPanel();
    act(() => screen.getByTestId('profile-gap-missing_phone-action').focus());

    setHook({ gaps: [gap('missing_email'), gap('missing_linkedin')] });
    rerender(<ProfileGapsPanel contactId="c1" actions={actions} />);

    expect(
      screen.getByTestId('profile-gap-missing_linkedin-action')
    ).toHaveFocus();
  });

  it('moves focus to the previous item when the last gap resolves', () => {
    setHook({ gaps: [gap('missing_email'), gap('missing_phone')] });
    const { rerender, actions } = renderPanel();
    act(() => screen.getByTestId('profile-gap-missing_phone-action').focus());

    setHook({ gaps: [gap('missing_email')] });
    rerender(<ProfileGapsPanel contactId="c1" actions={actions} />);

    expect(
      screen.getByTestId('profile-gap-missing_email-action')
    ).toHaveFocus();
  });

  it('moves focus to the heading when no gap is left', () => {
    setHook({ gaps: [gap('missing_email')] });
    const { rerender, actions } = renderPanel();
    act(() => screen.getByTestId('profile-gap-missing_email-action').focus());

    setHook({ gaps: [] });
    rerender(<ProfileGapsPanel contactId="c1" actions={actions} />);

    expect(screen.getByTestId('profile-gaps-heading')).toHaveFocus();
  });

  it('keeps focus on a nested gap when the orphan resolves and the item reparents', () => {
    setHook({
      gaps: [gap('orphan'), gap('missing_email'), gap('missing_phone')],
    });
    const { rerender, actions } = renderPanel();
    const before = screen.getByTestId('profile-gap-missing_phone-action');
    act(() => before.focus());

    setHook({ gaps: [gap('missing_email'), gap('missing_phone')] });
    rerender(<ProfileGapsPanel contactId="c1" actions={actions} />);

    const after = screen.getByTestId('profile-gap-missing_phone-action');
    expect(after).not.toBe(before); // remounted under a new parent
    expect(after).toHaveFocus();
  });

  it('keeps focus on a gap that moves under a newly appeared orphan', () => {
    setHook({ gaps: [gap('missing_email'), gap('missing_phone')] });
    const { rerender, actions } = renderPanel();
    act(() => screen.getByTestId('profile-gap-missing_phone-action').focus());

    setHook({
      gaps: [gap('orphan'), gap('missing_email'), gap('missing_phone')],
    });
    rerender(<ProfileGapsPanel contactId="c1" actions={actions} />);

    expect(
      screen.getByTestId('profile-gap-missing_phone-action')
    ).toHaveFocus();
  });

  it('does not pull focus back after the user left the gap for blank space', () => {
    setHook({ gaps: [gap('missing_email'), gap('missing_phone')] });
    const { rerender, actions } = renderPanel();
    const action = screen.getByTestId('profile-gap-missing_email-action');
    act(() => action.focus());
    act(() => action.blur()); // a click on a non-focusable area
    expect(document.body).toHaveFocus();

    setHook({ gaps: [gap('missing_phone')] });
    rerender(<ProfileGapsPanel contactId="c1" actions={actions} />);

    expect(document.body).toHaveFocus();
  });

  it('still rescues focus when the gap resolves after an app switch blurred the window', () => {
    setHook({ gaps: [gap('missing_email'), gap('missing_phone')] });
    const { rerender, actions } = renderPanel();
    const action = screen.getByTestId('profile-gap-missing_email-action');
    act(() => action.focus());
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    act(() => action.blur()); // window blur: relatedTarget null
    hasFocus.mockRestore();

    setHook({ gaps: [gap('missing_phone')] });
    rerender(<ProfileGapsPanel contactId="c1" actions={actions} />);

    expect(
      screen.getByTestId('profile-gap-missing_phone-action')
    ).toHaveFocus();
  });

  it('does not steal focus that already moved elsewhere', () => {
    const actions = makeActions();
    const view = () => (
      <>
        <input data-testid="outside" />
        <ProfileGapsPanel contactId="c1" actions={actions} />
      </>
    );
    setHook({ gaps: [gap('missing_email'), gap('missing_phone')] });
    const { rerender } = render(view());
    act(() => screen.getByTestId('profile-gap-missing_email-action').focus());
    act(() => screen.getByTestId('outside').focus());

    setHook({ gaps: [gap('missing_phone')] });
    rerender(view());

    expect(screen.getByTestId('outside')).toHaveFocus();
  });
});

describe('gaps.* copy in the locale files (AC3, AC9)', () => {
  const locales = path.resolve(
    __dirname,
    '../../../../src/renderer/src/i18n/locales'
  );
  const load = (lng: string) =>
    JSON.parse(fs.readFileSync(path.join(locales, `${lng}.json`), 'utf8'))
      .gaps as Record<string, any>;

  it('stale_interaction says "contacted" and never "verified"', () => {
    const en = load('en');
    expect(en.stale_interaction.description).toContain('contacted');
    expect(en.stale_interaction.description).toContain('{{daysSince}}');
    expect(en.stale_interaction.descriptionNever).toBe(
      'No recorded interaction'
    );
    expect(JSON.stringify(en).toLowerCase()).not.toContain('verified');
  });

  it.each(['en', 'fr'])(
    '%s has description, action and label for every gap type',
    (lng) => {
      const gaps = load(lng);
      for (const type of ALL_TYPES) {
        expect(gaps[type]?.description, `${lng} ${type}`).toBeTruthy();
        expect(gaps[type]?.action, `${lng} ${type}`).toBeTruthy();
        expect(gaps[type]?.label, `${lng} ${type}`).toBeTruthy();
      }
      for (const key of [
        'panelTitle',
        'loading',
        'error',
        'retry',
        'empty',
        'nestedLabel',
      ]) {
        expect(gaps[key], `${lng} ${key}`).toBeTruthy();
      }
      expect(Object.keys(gaps.severity).sort()).toEqual([
        'high',
        'low',
        'medium',
      ]);
      expect(gaps.announce.appeared).toContain('{{gap}}');
      expect(gaps.announce.resolved).toContain('{{gap}}');
      // Story 49.4 disposition copy.
      for (const key of ['dismissed', 'snoozed', 'restored']) {
        expect(gaps.announce[key], `${lng} announce.${key}`).toContain(
          '{{gap}}'
        );
      }
      const d = gaps.disposition;
      for (const key of ['dismiss', 'snooze', 'dismissedNotice']) {
        expect(d[key], `${lng} disposition.${key}`).toContain('{{gap}}');
      }
      for (const key of [
        'snoozeMenuLabel',
        'snoozeDays_one',
        'snoozeDays_other',
        'snoozedNotice_one',
        'snoozedNotice_other',
        'undo',
        'closeNotice',
        'hidden_one',
        'hidden_other',
        'allHidden',
      ]) {
        expect(d[key], `${lng} disposition.${key}`).toBeTruthy();
      }
      for (const action of ['dismiss', 'snooze', 'clear']) {
        expect(d.error[action], `${lng} error.${action}`).toContain('{{gap}}');
      }
      // Undo is neutral: it may restore an older snooze, not show the gap.
      expect(d.undoLabel).toBeUndefined();
    }
  );
});

describe('every gaps.* key the panel requests ships in en.json and fr.json', () => {
  const locales = path.resolve(
    __dirname,
    '../../../../src/renderer/src/i18n/locales'
  );
  const resolve = (lng: string, key: string): unknown =>
    key
      .split('.')
      .reduce<unknown>(
        (node, part) =>
          node && typeof node === 'object'
            ? (node as Record<string, unknown>)[part]
            : undefined,
        JSON.parse(fs.readFileSync(path.join(locales, `${lng}.json`), 'utf8'))
      );

  it('resolves every recorded key across all states and gap types', () => {
    i18nState.requested.clear();
    const states: Array<Partial<UseProfileGapsResult>> = [
      { status: 'loading' },
      { status: 'error', error: 'x' },
      { status: 'ready', gaps: [] },
      {
        status: 'ready',
        gaps: ALL_TYPES.map((t) => gap(t)),
        refreshError: 'x',
        announcement: { appeared: ALL_TYPES, resolved: ALL_TYPES, sequence: 1 },
      },
      {
        status: 'ready',
        gaps: [gap('stale_interaction', { daysSince: null })],
      },
      // Story 49.4: hidden gaps and disposition-caused announcements.
      { status: 'ready', gaps: [], hiddenCount: 2 },
      {
        status: 'ready',
        gaps: [gap('missing_email')],
        hiddenCount: 1,
        announcement: {
          appeared: [],
          resolved: ['missing_phone'],
          sequence: 2,
          cause: 'dismiss',
        },
      },
      {
        status: 'ready',
        gaps: [gap('missing_email')],
        announcement: {
          appeared: [],
          resolved: ['missing_phone'],
          sequence: 3,
          cause: 'snooze',
        },
      },
      {
        status: 'ready',
        gaps: [gap('missing_email')],
        announcement: {
          appeared: ['missing_phone'],
          resolved: [],
          sequence: 4,
          cause: 'clear',
        },
      },
      {
        status: 'ready',
        gaps: (['high', 'medium', 'low'] as const).map((severity, i) =>
          gap(ALL_TYPES[i + 1], { severity })
        ),
      },
    ];
    for (const state of states) {
      setHook(state);
      const { unmount } = renderPanel();
      unmount();
    }

    const keys = [...i18nState.requested];
    expect(keys.length).toBeGreaterThan(30);
    // i18next resolves a key requested with `count` through its plural forms.
    const resolves = (lng: string, key: string) =>
      [key, `${key}_one`, `${key}_other`].some((k) => {
        const value = resolve(lng, k);
        return typeof value === 'string' && value !== '';
      });
    for (const lng of ['en', 'fr']) {
      const missing = keys.filter((key) => !resolves(lng, key));
      expect(missing, lng).toEqual([]);
    }
  });
});
