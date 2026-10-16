// SPDX-License-Identifier: EUPL-1.2
/**
 * WhatToFixList — Story 49.5 (AC1, AC7, AC8, AC10, AC11).
 *
 * Runs the real `useGapReview`, `useGapReviewActions` and `useGapDispositions`
 * against a mocked typed client, and translates with a real i18next instance
 * loaded from `en.json`, so a missing key shows up as a raw key here. The
 * edit dialogs are stubbed: they belong to 49.3 and are tested there.
 */
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  GapReviewItemView,
  GapSignalView,
  GapType,
} from '../../../../src/renderer/src/ipc/operations/intelligenceOperations';

vi.mock('react-i18next', async () => {
  const i18next = (await import('i18next')).default;
  const en = (await import('../../../../src/renderer/src/i18n/locales/en.json'))
    .default;
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  const t = i18n.t.bind(i18n);
  return {
    useTranslation: () => ({ t, i18n }),
    initReactI18next: { type: '3rdParty', init: () => {} },
  };
});

const {
  mockGapReview,
  mockGapDisposition,
  mockGetDetail,
  mockNavigate,
  subscribers,
} = vi.hoisted(() => ({
  mockGapReview: vi.fn(),
  mockGapDisposition: vi.fn(),
  mockGetDetail: vi.fn(),
  mockNavigate: vi.fn(),
  subscribers: [] as Array<(changes: unknown[]) => void>,
}));

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  intelligenceDirectClient: {
    gapReview: mockGapReview,
    gapDisposition: mockGapDisposition,
  },
  contactClient: { getDetail: mockGetDetail },
}));

vi.mock('../../../../src/renderer/src/services/UnifiedDataService', () => ({
  dataService: {
    subscribe: (_type: string, cb: (changes: unknown[]) => void) => {
      subscribers.push(cb);
      return () => {
        subscribers.splice(subscribers.indexOf(cb), 1);
      };
    },
  },
}));

vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));

vi.mock('../../../../src/renderer/src/components/ContactModal', () => ({
  ContactModal: ({ contactId, focusField, onSubmit, onOpenChange }: any) => (
    <div role="dialog" data-testid="contact-modal">
      <span data-testid="contact-modal-target">
        {contactId}:{focusField}
      </span>
      <button type="button" onClick={() => onSubmit()}>
        save
      </button>
      <button type="button" onClick={() => onOpenChange(false)}>
        cancel
      </button>
    </div>
  ),
}));

vi.mock(
  '../../../../src/renderer/src/components/ContactDetail/LinkCompanyDialog',
  () => ({
    LinkCompanyDialog: function LinkCompanyDialogStub({
      open,
      contactId,
      onOpenChange,
      onLinked,
    }: any) {
      // Like Radix: remember the opener and give focus back on close.
      const opener = React.useRef<HTMLElement | null>(null);
      if (open && !opener.current) {
        opener.current = document.activeElement as HTMLElement;
      }
      if (!open) return null;
      return (
        <div role="dialog" data-testid="link-company-dialog">
          <span data-testid="link-company-target">{contactId}</span>
          <button
            type="button"
            onClick={async () => {
              onOpenChange(false);
              opener.current?.focus();
              await onLinked();
            }}
          >
            link
          </button>
        </div>
      );
    },
  })
);

import { WhatToFixList } from '../../../../src/renderer/src/components/ContactIntelligence/WhatToFixList';

const SEVERITY: Record<GapType, GapSignalView['severity']> = {
  orphan: 'high',
  missing_email: 'high',
  missing_company_relation: 'medium',
  incomplete_role: 'medium',
  stale_interaction: 'medium',
  missing_phone: 'low',
  missing_linkedin: 'low',
};

const item = (
  entityId: string,
  gapTypes: GapType[],
  displayName: string | null = entityId
): GapReviewItemView => ({
  entityId,
  displayName,
  lastInteractionAt: null,
  gaps: gapTypes.map((gapType) => ({
    entityId,
    gapType,
    severity: SEVERITY[gapType],
    description: `BACKEND DESCRIPTION ${gapType}`,
    recommendedAction: `BACKEND ACTION ${gapType}`,
    confidence: 1,
    daysSince: gapType === 'stale_interaction' ? 120 : null,
  })),
});

function reviewPage(
  items: GapReviewItemView[],
  extra: Record<string, unknown> = {}
) {
  return {
    success: true,
    data: {
      items,
      totalContacts: items.length,
      page: 1,
      pageSize: 50,
      ...extra,
    },
  };
}

const ADA = item('a', ['missing_email', 'missing_phone'], 'Ada Lovelace');
const BOB = item('b', ['stale_interaction'], 'Bob');

async function renderList(first = reviewPage([ADA, BOB])) {
  mockGapReview.mockResolvedValueOnce(first);
  const utils = render(<WhatToFixList />);
  await waitFor(() =>
    expect(screen.queryByTestId('what-to-fix-loading')).not.toBeInTheDocument()
  );
  return utils;
}

const live = () => screen.getByTestId('what-to-fix-live');

const focusOf = (entityId: string, after: GapReviewItemView | null) => ({
  focus: [{ entityId, item: after }],
});

const kgChange = (entityId: string) =>
  act(() => {
    for (const cb of subscribers) cb([{ entityId, operation: 'updated' }]);
  });

beforeEach(() => {
  mockGapReview.mockReset();
  mockGapDisposition.mockReset();
  mockGetDetail.mockReset();
  mockNavigate.mockReset();
  subscribers.length = 0;
});

describe('WhatToFixList — states (AC10)', () => {
  it('shows a loading state until the first page arrives', async () => {
    let resolve!: (value: unknown) => void;
    mockGapReview.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    render(<WhatToFixList />);

    expect(screen.getByTestId('what-to-fix-loading')).toHaveTextContent(
      'Looking for profile gaps…'
    );
    expect(
      screen.queryByTestId('what-to-fix-all-clear')
    ).not.toBeInTheDocument();

    await act(async () => resolve(reviewPage([])));
    expect(screen.getByTestId('what-to-fix-all-clear')).toBeInTheDocument();
  });

  it('shows the all-clear only on a successful empty result', async () => {
    await renderList(reviewPage([]));

    expect(screen.getByTestId('what-to-fix-all-clear')).toHaveTextContent(
      'No open profile gaps. Every contact is complete.'
    );
  });

  it('shows an error with retry on failure, never the all-clear', async () => {
    const user = userEvent.setup();
    await renderList({ success: false, error: 'boom' } as never);

    expect(screen.getByTestId('what-to-fix-error')).toHaveTextContent(
      'The list of profile gaps could not be loaded.'
    );
    expect(
      screen.queryByTestId('what-to-fix-all-clear')
    ).not.toBeInTheDocument();

    mockGapReview.mockResolvedValueOnce(reviewPage([ADA]));
    await user.click(screen.getByTestId('what-to-fix-retry'));

    expect(await screen.findByTestId('what-to-fix-item-a')).toBeInTheDocument();
  });
});

describe('WhatToFixList — rendering (AC1, AC11)', () => {
  it('renders contacts in the received order with localized gap text and severity', async () => {
    await renderList();

    const items = within(screen.getByTestId('what-to-fix-list')).getAllByRole(
      'listitem',
      { name: /Ada Lovelace|Bob/ }
    );
    expect(items.map((li) => li.getAttribute('data-testid'))).toEqual([
      'what-to-fix-item-a',
      'what-to-fix-item-b',
    ]);
    const ada = screen.getByTestId('what-to-fix-item-a');
    expect(ada).toHaveTextContent('No email address on file');
    expect(ada).toHaveTextContent('No phone number on file');
    expect(ada).toHaveTextContent('2 gaps');
    expect(
      within(ada).getByTestId('profile-gap-missing_email-severity')
    ).toHaveTextContent('High');
    expect(screen.getByTestId('what-to-fix-item-b')).toHaveTextContent(
      'Not contacted in 120 days'
    );
    expect(screen.getByTestId('what-to-fix-total')).toHaveTextContent(
      '2 contacts with open gaps'
    );
    expect(document.body.textContent).not.toContain('BACKEND');
    expect(document.body.textContent).not.toMatch(/gaps\.review\./);
  });

  it('falls back to a localized name and gives every control an accessible name', async () => {
    await renderList(reviewPage([item('x', ['missing_email'], null)]));

    const row = screen.getByTestId('what-to-fix-item-x');
    expect(row).toHaveAccessibleName('Unnamed contact');
    expect(
      within(row).getByRole('button', { name: 'Dismiss the Email gap' })
    ).toBeInTheDocument();
    expect(
      within(row).getByRole('button', { name: 'Snooze the Email gap' })
    ).toBeInTheDocument();
    expect(
      within(row).getByRole('list', { name: 'Gaps for Unnamed contact' })
    ).toBeInTheDocument();
  });

  it('groups the field gaps of an orphan under it', async () => {
    await renderList(
      reviewPage([item('o', ['orphan', 'missing_email'], 'Orphan')])
    );

    const orphan = screen.getByTestId('profile-gap-orphan');
    expect(
      within(orphan).getByTestId('profile-gap-missing_email')
    ).toBeInTheDocument();
  });

  it('is keyboard-navigable: name, action, dismiss and snooze are tab stops in order', async () => {
    const user = userEvent.setup();
    await renderList(reviewPage([item('a', ['missing_email'], 'Ada')]));

    await user.tab();
    expect(screen.getByTestId('what-to-fix-open-a')).toHaveFocus();
    await user.tab();
    expect(
      screen.getByTestId('profile-gap-missing_email-action')
    ).toHaveFocus();
    await user.tab();
    expect(
      screen.getByTestId('profile-gap-missing_email-dismiss')
    ).toHaveFocus();
    await user.tab();
    expect(
      screen.getByTestId('profile-gap-missing_email-snooze')
    ).toHaveFocus();

    await user.keyboard('{Shift>}{Tab}{Tab}{Tab}{/Shift}{Enter}');
    expect(mockNavigate).toHaveBeenCalledWith('/contacts/a');
  });

  it('keeps each row mounted across a reorder (stable keys)', async () => {
    await renderList();
    const bob = screen.getByTestId('what-to-fix-item-b');

    mockGapReview.mockResolvedValueOnce(
      reviewPage(
        [BOB, item('a', ['missing_phone'], 'Ada Lovelace')],
        focusOf('a', item('a', ['missing_phone'], 'Ada Lovelace'))
      )
    );
    kgChange('a');

    await waitFor(() =>
      expect(
        screen
          .getAllByTestId(/^what-to-fix-item-/)
          .map((el) => el.dataset.testid)
      ).toEqual(['what-to-fix-item-b', 'what-to-fix-item-a'])
    );
    expect(screen.getByTestId('what-to-fix-item-b')).toBe(bob);
  });

  it('pages 50 at a time', async () => {
    const user = userEvent.setup();
    await renderList(reviewPage([ADA], { totalContacts: 120 }));

    expect(screen.getByTestId('what-to-fix-page')).toHaveTextContent(
      'Page 1 of 3'
    );
    expect(screen.getByTestId('what-to-fix-previous')).toBeDisabled();

    mockGapReview.mockResolvedValueOnce(
      reviewPage([BOB], { totalContacts: 120, page: 2 })
    );
    await user.click(screen.getByTestId('what-to-fix-next'));

    expect(await screen.findByTestId('what-to-fix-item-b')).toBeInTheDocument();
    expect(mockGapReview).toHaveBeenLastCalledWith({ page: 2 });
    expect(screen.getByTestId('what-to-fix-page')).toHaveTextContent(
      'Page 2 of 3'
    );
  });

  it('is busy while a page loads, and keeps the list with a retry when it fails', async () => {
    const user = userEvent.setup();
    await renderList(reviewPage([ADA], { totalContacts: 120 }));
    let resolve!: (value: unknown) => void;
    mockGapReview.mockReturnValueOnce(new Promise((r) => (resolve = r)));

    await user.click(screen.getByTestId('what-to-fix-next'));

    expect(screen.getByTestId('what-to-fix-pagination')).toHaveAttribute(
      'aria-busy',
      'true'
    );
    expect(screen.getByTestId('what-to-fix-next')).toBeDisabled();
    expect(screen.getByTestId('what-to-fix-list')).toHaveAttribute(
      'aria-busy',
      'true'
    );

    await act(async () => resolve({ success: false, error: 'offline' }));

    expect(screen.getByTestId('what-to-fix-page-error')).toHaveTextContent(
      'This page could not be loaded.'
    );
    expect(screen.getByTestId('what-to-fix-item-a')).toBeInTheDocument();
    expect(screen.getByTestId('what-to-fix-next')).toBeEnabled();

    mockGapReview.mockResolvedValueOnce(
      reviewPage([BOB], { totalContacts: 120, page: 2 })
    );
    await user.click(screen.getByTestId('what-to-fix-page-retry'));
    expect(await screen.findByTestId('what-to-fix-item-b')).toBeInTheDocument();
    expect(mockGapReview).toHaveBeenLastCalledWith({ page: 2 });
  });

  it('opens on the initial page and reports the page shown', async () => {
    const onPageChange = vi.fn();
    mockGapReview.mockResolvedValueOnce(
      reviewPage([BOB], { totalContacts: 120, page: 3 })
    );

    render(<WhatToFixList initialPage={3} onPageChange={onPageChange} />);

    expect(await screen.findByTestId('what-to-fix-item-b')).toBeInTheDocument();
    expect(mockGapReview).toHaveBeenCalledWith({ page: 3 });
    expect(onPageChange).toHaveBeenCalledWith(3);
  });
});

describe('WhatToFixList — inline actions (AC7, AC8)', () => {
  it('opens ContactModal focused on the field, then recomputes the contact and announces the delta', async () => {
    const user = userEvent.setup();
    await renderList();
    mockGetDetail.mockResolvedValueOnce({
      success: true,
      data: { contact: { id: 'a', firstName: 'Ada' }, employment: [] },
    });

    await user.click(
      within(screen.getByTestId('what-to-fix-item-a')).getByRole('button', {
        name: 'Add email',
      })
    );

    expect(mockGetDetail).toHaveBeenCalledWith({
      id: 'a',
      includeEmployment: true,
    });
    expect(await screen.findByTestId('contact-modal-target')).toHaveTextContent(
      'a:email'
    );

    const after = item('a', ['missing_phone'], 'Ada Lovelace');
    mockGapReview.mockResolvedValueOnce(
      reviewPage([after, BOB], focusOf('a', after))
    );
    await user.click(screen.getByRole('button', { name: 'save' }));

    await waitFor(() =>
      expect(live()).toHaveTextContent('Ada Lovelace: Email gap resolved')
    );
    expect(mockGapReview).toHaveBeenLastCalledWith({
      page: 1,
      focusEntityIds: ['a'],
    });
    expect(live()).not.toHaveTextContent('Bob');
    expect(screen.queryByTestId('contact-modal')).not.toBeInTheDocument();
  });

  it('keeps the item and shows an error when the action cannot open', async () => {
    const user = userEvent.setup();
    await renderList();
    mockGetDetail.mockResolvedValueOnce({ success: false, error: 'gone' });

    await user.click(
      within(screen.getByTestId('what-to-fix-item-a')).getByRole('button', {
        name: 'Add phone',
      })
    );

    expect(
      await screen.findByTestId('what-to-fix-action-error-a')
    ).toHaveTextContent('The Phone action could not be opened.');
    expect(screen.getByTestId('what-to-fix-item-a')).toHaveTextContent(
      'No phone number on file'
    );
    expect(screen.queryByTestId('contact-modal')).not.toBeInTheDocument();
  });

  it('opens LinkCompanyDialog for the contact and recomputes it once linked', async () => {
    const user = userEvent.setup();
    await renderList(
      reviewPage([item('c', ['missing_company_relation'], 'Cy')])
    );

    await user.click(screen.getByRole('button', { name: 'Link a company' }));
    expect(screen.getByTestId('link-company-target')).toHaveTextContent('c');

    mockGapReview.mockResolvedValueOnce(reviewPage([], focusOf('c', null)));
    await user.click(screen.getByRole('button', { name: 'link' }));

    await waitFor(() =>
      expect(live()).toHaveTextContent(
        'Cy: Company gap resolved. Cy has no gaps left to fix'
      )
    );
    expect(screen.getByTestId('what-to-fix-all-clear')).toBeInTheDocument();
    expect(screen.getByTestId('what-to-fix-heading')).toHaveFocus();
  });

  it('deep-links a stale interaction to the Notes tab', async () => {
    const user = userEvent.setup();
    await renderList();

    await user.click(
      screen.getByRole('button', { name: 'Log an interaction' })
    );

    expect(mockNavigate).toHaveBeenCalledWith('/contacts/b?tab=notes');
  });

  it('dismisses a gap with ONE refresh for the write and its kg:change, and names the dismissal', async () => {
    const user = userEvent.setup();
    await renderList();
    mockGapReview.mockClear();
    mockGapDisposition.mockImplementationOnce(async () => {
      kgChange('a'); // the main process broadcasts before it replies
      return { success: true, data: {} };
    });
    const after = item('a', ['missing_phone'], 'Ada Lovelace');
    mockGapReview.mockResolvedValue(
      reviewPage([BOB, after], focusOf('a', after))
    );

    await user.click(
      within(screen.getByTestId('what-to-fix-item-a')).getByRole('button', {
        name: 'Dismiss the Email gap',
      })
    );

    expect(mockGapDisposition).toHaveBeenCalledWith({
      entityId: 'a',
      gapType: 'missing_email',
      action: 'dismiss',
    });
    await waitFor(() =>
      expect(live()).toHaveTextContent('Ada Lovelace: Email gap dismissed')
    );
    expect(mockGapReview).toHaveBeenCalledTimes(1);
    expect(live()).not.toHaveTextContent('Phone');
    expect(screen.getByTestId('what-to-fix-notice-a')).toHaveTextContent(
      'Email gap dismissed'
    );
  });

  it('keeps Undo after the row whose last gap was dismissed leaves the list', async () => {
    const user = userEvent.setup();
    const solo = item('x', ['missing_email'], 'Xena');
    await renderList(reviewPage([solo, BOB]));
    mockGapDisposition.mockResolvedValue({ success: true, data: {} });
    mockGapReview.mockResolvedValueOnce(reviewPage([BOB], focusOf('x', null)));

    await user.click(
      within(screen.getByTestId('what-to-fix-item-x')).getByRole('button', {
        name: 'Dismiss the Email gap',
      })
    );
    await waitFor(() =>
      expect(screen.queryByTestId('what-to-fix-item-x')).not.toBeInTheDocument()
    );

    const notice = screen.getByTestId('what-to-fix-notice-x');
    expect(notice).toHaveTextContent('Xena');
    mockGapReview.mockResolvedValueOnce(
      reviewPage([solo, BOB], focusOf('x', solo))
    );
    await user.click(within(notice).getByRole('button', { name: 'Undo' }));

    expect(mockGapDisposition).toHaveBeenLastCalledWith({
      entityId: 'x',
      gapType: 'missing_email',
      action: 'clear',
    });
    expect(await screen.findByTestId('what-to-fix-item-x')).toBeInTheDocument();
  });

  it('keeps the gap and shows an error when a dismissal fails', async () => {
    const user = userEvent.setup();
    await renderList();
    mockGapDisposition.mockResolvedValueOnce({ success: false, error: 'no' });

    await user.click(
      within(screen.getByTestId('what-to-fix-item-a')).getByRole('button', {
        name: 'Dismiss the Email gap',
      })
    );

    expect(
      await within(
        await screen.findByTestId('what-to-fix-notice-a')
      ).findByTestId('profile-gaps-disposition-error')
    ).toHaveTextContent('The Email gap could not be dismissed.');
    expect(screen.getByTestId('what-to-fix-item-a')).toHaveTextContent(
      'No email address on file'
    );
  });

  it('keeps the last known gaps with an error and a retry when a recompute fails', async () => {
    const user = userEvent.setup();
    await renderList();
    mockGapReview.mockResolvedValueOnce({ success: false, error: 'boom' });

    kgChange('a');

    expect(
      await screen.findByTestId('what-to-fix-recompute-error-a')
    ).toHaveTextContent("This contact's gaps could not be refreshed.");
    expect(screen.getByTestId('what-to-fix-item-a')).toHaveTextContent(
      'No email address on file'
    );
    expect(
      screen.queryByTestId('what-to-fix-all-clear')
    ).not.toBeInTheDocument();

    const after = item('a', ['missing_email', 'missing_phone'], 'Ada Lovelace');
    mockGapReview.mockResolvedValueOnce(
      reviewPage([after, BOB], focusOf('a', after))
    );
    await user.click(
      screen.getByRole('button', { name: 'Refresh the gaps of Ada Lovelace' })
    );
    await waitFor(() =>
      expect(
        screen.queryByTestId('what-to-fix-recompute-error-a')
      ).not.toBeInTheDocument()
    );
  });
});

describe('WhatToFixList — action map and edit guard (AC7, AC8)', () => {
  const detail = {
    success: true,
    data: { contact: { id: 'g', firstName: 'Gil' }, employment: [] },
  };

  it.each([
    ['missing_phone', 'Add phone', 'g:phone'],
    ['missing_linkedin', 'Add LinkedIn profile', 'g:linkedinUrl'],
  ] as const)(
    '%s opens ContactModal on the right field',
    async (gapType, label, target) => {
      const user = userEvent.setup();
      await renderList(
        reviewPage([item('g', [gapType, 'missing_company_relation'], 'Gil')])
      );
      mockGetDetail.mockResolvedValueOnce(detail);

      await user.click(screen.getByRole('button', { name: label }));

      expect(
        await screen.findByTestId('contact-modal-target')
      ).toHaveTextContent(target);
    }
  );

  it.each([
    ['incomplete_role', 'Add job title and company'],
    ['orphan', 'Link this contact'],
  ] as const)(
    '%s opens LinkCompanyDialog for the contact',
    async (gapType, label) => {
      const user = userEvent.setup();
      await renderList(reviewPage([item('g', [gapType], 'Gil')]));

      await user.click(screen.getByRole('button', { name: label }));

      expect(screen.getByTestId('link-company-target')).toHaveTextContent('g');
      expect(mockGetDetail).not.toHaveBeenCalled();
    }
  );

  it('ignores a second edit while one is opening, and drops nothing on success', async () => {
    const user = userEvent.setup();
    await renderList();
    let resolve!: (value: unknown) => void;
    mockGetDetail.mockReturnValueOnce(new Promise((r) => (resolve = r)));

    const ada = screen.getByTestId('what-to-fix-item-a');
    await user.click(within(ada).getByRole('button', { name: 'Add email' }));
    await user.click(within(ada).getByRole('button', { name: 'Add phone' }));
    expect(mockGetDetail).toHaveBeenCalledTimes(1);

    await act(async () =>
      resolve({ success: true, data: { contact: { id: 'a' }, employment: [] } })
    );
    expect(screen.getByTestId('contact-modal-target')).toHaveTextContent(
      'a:email'
    );
  });

  it('clears an action error once the contact is recomputed', async () => {
    const user = userEvent.setup();
    await renderList();
    mockGetDetail.mockResolvedValueOnce({ success: false });

    await user.click(
      within(screen.getByTestId('what-to-fix-item-a')).getByRole('button', {
        name: 'Add phone',
      })
    );
    expect(
      await screen.findByTestId('what-to-fix-action-error-a')
    ).toBeInTheDocument();

    mockGapReview.mockResolvedValueOnce(
      reviewPage([ADA, BOB], focusOf('a', ADA))
    );
    kgChange('a');

    await waitFor(() =>
      expect(
        screen.queryByTestId('what-to-fix-action-error-a')
      ).not.toBeInTheDocument()
    );
  });
});

describe('WhatToFixList — focus (AC11)', () => {
  it('moves focus to the next gap of the row when the focused gap resolves', async () => {
    await renderList();
    act(() => screen.getByTestId('profile-gap-missing_email-action').focus());

    const after = item('a', ['missing_phone'], 'Ada Lovelace');
    mockGapReview.mockResolvedValueOnce(
      reviewPage([after, BOB], focusOf('a', after))
    );
    kgChange('a');

    await waitFor(() =>
      expect(
        within(screen.getByTestId('what-to-fix-item-a')).getByTestId(
          'profile-gap-missing_phone-action'
        )
      ).toHaveFocus()
    );
  });

  it('does not pull focus back to the list after the user left it', async () => {
    const user = userEvent.setup();
    await renderList();
    act(() => screen.getByTestId('what-to-fix-open-a').focus());
    await user.click(document.body);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    mockGapReview.mockResolvedValueOnce(reviewPage([BOB], focusOf('a', null)));
    kgChange('a');

    await waitFor(() =>
      expect(screen.queryByTestId('what-to-fix-item-a')).not.toBeInTheDocument()
    );
    expect(screen.getByTestId('what-to-fix-heading')).not.toHaveFocus();
  });
});

describe('What to Fix copy in the locale files (AC9, AC11)', () => {
  const locales = path.resolve(
    __dirname,
    '../../../../src/renderer/src/i18n/locales'
  );
  const load = (lng: string) =>
    JSON.parse(fs.readFileSync(path.join(locales, `${lng}.json`), 'utf8'));

  it.each(['en', 'fr'])('%s carries every key the surface reads', (lng) => {
    const locale = load(lng);
    const review = locale.gaps.review;
    for (const key of [
      'title',
      'description',
      'loading',
      'error',
      'pageError',
      'allClear',
      'total_one',
      'total_other',
      'gapCount_one',
      'gapCount_other',
      'contactGaps',
      'unnamed',
      'recomputeError',
      'recomputeRetry',
      'actionError',
      'pagination',
      'previous',
      'next',
      'pageOf',
    ]) {
      expect(review[key], `${lng} gaps.review.${key}`).toBeTruthy();
    }
    expect(review.announce.contact).toContain('{{changes}}');
    expect(review.announce.left).toContain('{{name}}');
    expect(locale.recheckQueue.tabs.verification).toBeTruthy();
    expect(locale.recheckQueue.tabs.whatToFix).toBeTruthy();
    expect(locale.dashboard.profileGaps).toBeTruthy();
    expect(locale.dashboard.profileGapsUnavailable).toBeTruthy();
  });

  it('never presents profile gaps as verification staleness or reconnecting', () => {
    const en = load('en');
    const copy = JSON.stringify([
      en.gaps.review,
      en.recheckQueue.tabs.whatToFix,
      en.dashboard.profileGaps,
    ]).toLowerCase();
    expect(copy).not.toMatch(/verif|reconnect|stale/);
  });
});
