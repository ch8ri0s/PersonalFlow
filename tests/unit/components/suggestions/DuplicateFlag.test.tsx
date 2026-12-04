// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.2 — a contact proposal flagged `possible_duplicate_of` an existing
 * contact: the card line, its three actions, the inferred company, and the
 * field-by-field merge review.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { SuggestionCard } from '../../../../src/renderer/src/components/suggestions/SuggestionCard';
import {
  buildMergeRows,
  notMergedFields,
} from '../../../../src/renderer/src/components/suggestions/duplicate/ProposalMergeDialog';
import type { Suggestion } from '../../../../src/renderer/src/hooks/ai/useSuggestions';

const { getDetail, mergeIntoExisting } = vi.hoisted(() => ({
  getDetail: vi.fn(),
  mergeIntoExisting: vi.fn(),
}));

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  contactClient: { getDetail },
  suggestionClient: { mergeIntoExisting },
}));

const EXISTING = {
  success: true,
  data: {
    contact: {
      firstName: 'John',
      lastName: 'Smith',
      emails: [{ email: 'john@old.example' }],
    },
    employment: [],
  },
};

function flagged(overrides: Partial<Suggestion> = {}): Suggestion {
  return {
    id: 'sug-1',
    suggestionType: 'contact',
    payload: {
      email: 'jon@new.example',
      firstName: 'Jon',
      lastName: 'Smith',
      possibleDuplicateOf: 'c-john',
      company: { companyName: 'Acme', domain: 'acme.ch' },
    },
    confidence: 0.5,
    status: 'pending',
    sourceContext: 'agent:claude-code',
    createdAt: '2026-11-27T10:00:00Z',
    updatedAt: '2026-11-27T10:00:00Z',
    ...overrides,
  };
}

const onApprove = vi.fn();

function renderCard(suggestion: Suggestion = flagged()) {
  return render(
    <MemoryRouter initialEntries={['/suggestions']}>
      <Routes>
        <Route
          path="/suggestions"
          element={
            <SuggestionCard
              suggestion={suggestion}
              onApprove={onApprove}
              onDismiss={vi.fn()}
              onDefer={vi.fn()}
            />
          }
        />
        <Route path="/contacts/:id" element={<p>contact page</p>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('SuggestionCard — possible duplicate (Story 77.2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getDetail.mockResolvedValue(EXISTING);
    mergeIntoExisting.mockResolvedValue({ success: true });
  });

  it('reads "Possible duplicate of {name}" with the name resolved from the id', async () => {
    renderCard();
    expect(
      await screen.findByText('Possible duplicate of John Smith')
    ).toBeInTheDocument();
    expect(getDetail).toHaveBeenCalledWith({
      id: 'c-john',
      includeEmployment: true,
    });
  });

  it('offers the three actions instead of Approve', async () => {
    renderCard();
    await screen.findByText('Possible duplicate of John Smith');
    expect(screen.getByText('Open existing')).toBeInTheDocument();
    expect(screen.getByText('Keep as new')).toBeInTheDocument();
    expect(screen.getByText('Merge into existing')).toBeInTheDocument();
    expect(screen.queryByText('Approve')).not.toBeInTheDocument();
  });

  it('shows the inferred company', () => {
    renderCard();
    expect(screen.getByTestId('suggestion-company')).toHaveTextContent(
      'Company: Acme'
    );
  });

  it('Open existing navigates to the contact', async () => {
    renderCard();
    await screen.findByText('Possible duplicate of John Smith');
    fireEvent.click(screen.getByText('Open existing'));
    expect(await screen.findByText('contact page')).toBeInTheDocument();
  });

  it('Keep as new approves through the existing approve path', async () => {
    renderCard();
    await screen.findByText('Possible duplicate of John Smith');
    fireEvent.click(screen.getByText('Keep as new'));
    expect(onApprove).toHaveBeenCalledWith('sug-1');
    expect(mergeIntoExisting).not.toHaveBeenCalled();
  });

  it('a deleted match reads "an existing contact" with Open and Merge disabled', async () => {
    getDetail.mockResolvedValue({
      success: false,
      error: 'not found',
      code: 'NOT_FOUND',
    });
    renderCard();
    expect(
      await screen.findByText('Possible duplicate of an existing contact')
    ).toBeInTheDocument();
    expect(screen.getByText('Open existing').closest('button')).toBeDisabled();
    expect(
      screen.getByText('Merge into existing').closest('button')
    ).toBeDisabled();
    expect(screen.getByText('Keep as new').closest('button')).toBeEnabled();
  });

  it('a deferred flagged card keeps the flag and its actions, not plain Approve', async () => {
    renderCard(flagged({ status: 'deferred' }));
    expect(
      await screen.findByText('Possible duplicate of John Smith')
    ).toBeInTheDocument();
    expect(screen.getByText('Keep as new')).toBeInTheDocument();
    expect(screen.queryByText('Approve')).not.toBeInTheDocument();
  });

  it('an approved flagged card shows no flag', () => {
    renderCard(flagged({ status: 'approved' }));
    expect(screen.queryByTestId('duplicate-flag')).not.toBeInTheDocument();
  });

  it('an unflagged contact card keeps Approve and shows no flag', () => {
    renderCard(
      flagged({ payload: { email: 'grace@navy.example', firstName: 'Grace' } })
    );
    expect(screen.getByText('Approve')).toBeInTheDocument();
    expect(screen.queryByTestId('duplicate-flag')).not.toBeInTheDocument();
    expect(getDetail).not.toHaveBeenCalled();
  });

  describe('Merge into existing review', () => {
    async function openMerge() {
      renderCard();
      await screen.findByText('Possible duplicate of John Smith');
      fireEvent.click(screen.getByText('Merge into existing'));
      return screen.findByTestId('proposal-merge-dialog');
    }

    it('opens a described dialog; nothing merges until confirmed', async () => {
      const dialog = await openMerge();
      expect(
        within(dialog).getByText(
          /Choose which proposed details to apply to John Smith/
        )
      ).toBeInTheDocument();
      expect(mergeIntoExisting).not.toHaveBeenCalled();
    });

    it('a mailbox proposal shows no not-merged notice', async () => {
      const dialog = await openMerge();
      expect(within(dialog).queryByTestId('merge-not-merged')).toBeNull();
    });

    it('an add-contact proposal lists the details the merge drops (Story 77.4)', async () => {
      const base = flagged();
      renderCard({
        ...base,
        payload: {
          ...base.payload,
          emails: ['jon@new.example', 'jon@home.example'],
          phones: ['+41 1'],
          tags: ['vip'],
          note: 'Met at the conference.',
        },
      });
      await screen.findByText('Possible duplicate of John Smith');
      fireEvent.click(screen.getByText('Merge into existing'));
      const dialog = await screen.findByTestId('proposal-merge-dialog');
      expect(within(dialog).getByTestId('merge-not-merged')).toHaveTextContent(
        'These proposed details are not merged: other emails, phones, tags, note. Add them to John Smith yourself if you want them.'
      );
    });

    it('defaults: name off, email on, company on when there is no current company', async () => {
      const dialog = await openMerge();
      const box = (label: string) =>
        within(dialog).getByRole('checkbox', { name: label });
      expect(box('Apply the proposed Name')).not.toBeChecked();
      expect(box('Apply the proposed Email')).toBeChecked();
      expect(box('Apply the proposed Company')).toBeChecked();
    });

    it('warns that a ticked company replaces the current employer', async () => {
      getDetail.mockResolvedValue({
        success: true,
        data: {
          ...EXISTING.data,
          employment: [{ companyName: 'Globex', isCurrent: true }],
        },
      });
      const dialog = await openMerge();
      expect(
        within(dialog).getByTestId('merge-company-replaces')
      ).toHaveTextContent('Replaces current employer Globex');
      expect(
        within(dialog).getByRole('checkbox', {
          name: 'Apply the proposed Company',
        })
      ).not.toBeChecked();
    });

    it('no employer warning when there is no current company', async () => {
      const dialog = await openMerge();
      expect(
        within(dialog).queryByTestId('merge-company-replaces')
      ).not.toBeInTheDocument();
    });

    it('confirm sends the ticked fields and closes', async () => {
      const dialog = await openMerge();
      fireEvent.click(
        within(dialog).getByRole('checkbox', {
          name: 'Apply the proposed Company',
        })
      );
      fireEvent.click(within(dialog).getByText('Merge'));
      await waitFor(() =>
        expect(mergeIntoExisting).toHaveBeenCalledWith({
          suggestionId: 'sug-1',
          targetEntityId: 'c-john',
          fields: { name: false, email: true, company: false },
        })
      );
      await waitFor(() =>
        expect(
          screen.queryByTestId('proposal-merge-dialog')
        ).not.toBeInTheDocument()
      );
    });

    it('a refusal is shown and the dialog stays open', async () => {
      mergeIntoExisting.mockResolvedValue({
        success: false,
        error: 'owned',
        code: 'EMAIL_OWNED_BY_OTHER',
      });
      const dialog = await openMerge();
      fireEvent.click(within(dialog).getByText('Merge'));
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'This email already belongs to another contact.'
      );
    });

    it('cancel changes nothing', async () => {
      const dialog = await openMerge();
      fireEvent.click(within(dialog).getByText('Cancel'));
      await waitFor(() =>
        expect(
          screen.queryByTestId('proposal-merge-dialog')
        ).not.toBeInTheDocument()
      );
      expect(mergeIntoExisting).not.toHaveBeenCalled();
      expect(onApprove).not.toHaveBeenCalled();
    });
  });
});

describe('buildMergeRows (Story 77.2)', () => {
  const target = {
    id: 'c-john',
    name: 'John Smith',
    emails: ['john@old.example'],
    currentCompany: 'Globex',
  };

  it('company defaults off when the existing contact has a current company', () => {
    const rows = buildMergeRows(flagged().payload, target);
    expect(rows.find((r) => r.field === 'company')).toMatchObject({
      proposed: 'Acme',
      existing: 'Globex',
      defaultChecked: false,
    });
  });

  it('lists only the fields the proposal carries', () => {
    const rows = buildMergeRows({ email: 'jon@new.example' }, target);
    expect(rows.map((r) => r.field)).toEqual(['email']);
  });
});

describe('notMergedFields (Story 77.4)', () => {
  it('names every add-contact detail the merge drops, in order', () => {
    expect(
      notMergedFields({
        email: 'a@x.example',
        emails: ['a@x.example', 'b@y.example'],
        phones: ['+41 1'],
        jobTitle: 'CTO',
        tags: ['vip'],
        linkedinUrl: 'https://linkedin.com/in/a',
        howWeMet: 'Conference',
      })
    ).toEqual([
      'extraEmails',
      'phones',
      'jobTitle',
      'tags',
      'linkedin',
      'note',
    ]);
  });

  it('is empty for a mailbox proposal', () => {
    expect(notMergedFields({ email: 'a@x.example', firstName: 'A' })).toEqual(
      []
    );
  });
});
