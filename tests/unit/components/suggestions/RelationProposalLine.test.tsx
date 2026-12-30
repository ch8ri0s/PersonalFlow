// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.7 — a `new_relation` suggestion card: "{A} {type wording from A's
 * side} {B}" with both names linked, the assistant's context and source
 * line, and its pending / accepted / dismissed / accepted-as-duplicate
 * states. Plus the approve toast for a relation proposal.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SuggestionCard } from '../../../../src/renderer/src/components/suggestions/SuggestionCard';
import { showApprovalToast } from '../../../../src/renderer/src/hooks/ai/approvalToast';
import type { Suggestion } from '../../../../src/renderer/src/hooks/ai/useSuggestions';

const { getBatch } = vi.hoisted(() => ({ getBatch: vi.fn() }));

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  kgEntityClient: { getBatch },
  contactClient: {},
  suggestionClient: {},
}));

function proposal(overrides: Partial<Suggestion> = {}): Suggestion {
  return {
    id: 'sug-rel-1',
    suggestionType: 'new_relation',
    // As the typed client delivers it: camelCased.
    payload: {
      fromId: 'ana',
      toId: 'ben',
      relationType: 'reports_to',
      context: 'Ben runs her team',
      provenance: { origin: 'user_request' },
    },
    confidence: 0.5,
    status: 'pending',
    sourceContext: 'agent:claude-desktop',
    createdAt: '2026-12-30T10:00:00Z',
    updatedAt: '2026-12-30T10:00:00Z',
    ...overrides,
  };
}

function renderCard(suggestion: Suggestion) {
  return render(
    <MemoryRouter>
      <SuggestionCard
        suggestion={suggestion}
        onApprove={vi.fn()}
        onDismiss={vi.fn()}
        onDefer={vi.fn()}
      />
    </MemoryRouter>
  );
}

const STORED = {
  fromEntityId: 'ben',
  fromName: 'Ben Ortiz',
  toEntityId: 'ana',
  toName: 'Ana Ruiz',
  relationType: 'manages',
  isEnded: false,
};

beforeEach(() => {
  getBatch.mockReset();
  getBatch.mockResolvedValue({
    success: true,
    data: [
      { id: 'ana', type: 'Contact', name: 'Ana Ruiz' },
      { id: 'ben', type: 'Contact', name: 'Ben Ortiz' },
    ],
  });
});

describe('relation proposal card (Story 95.7)', () => {
  it('reads "{A} {type from A\'s side} {B}" with both names linked', async () => {
    renderCard(proposal());

    const ana = await screen.findByRole('link', { name: 'Ana Ruiz' });
    const ben = screen.getByRole('link', { name: 'Ben Ortiz' });
    expect(ana).toHaveAttribute('href', '/contacts/ana');
    expect(ben).toHaveAttribute('href', '/contacts/ben');
    expect(screen.getByTestId('relation-proposal')).toHaveTextContent(
      'Ana Ruiz reports to Ben Ortiz'
    );
    expect(getBatch).toHaveBeenCalledWith({ ids: ['ana', 'ben'] });
  });

  it('shows the type badge, the title, the context and the assistant source', async () => {
    renderCard(proposal());
    await screen.findByRole('link', { name: 'Ana Ruiz' });

    expect(screen.getByText('Proposed link')).toBeInTheDocument();
    expect(screen.getByText('Proposed relationship')).toBeInTheDocument();
    expect(screen.getByText('Context: Ben runs her team')).toBeInTheDocument();
    expect(screen.getByText(/Claude Desktop/)).toBeInTheDocument();
    expect(
      screen.queryByTestId('relation-proposal-outcome')
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Approve/ })).toBeInTheDocument();
  });

  it('reads the snake_case payload too, and words a symmetric type', async () => {
    renderCard(
      proposal({
        payload: {
          from_id: 'ana',
          to_id: 'ben',
          relation_type: 'colleague_of',
        },
      })
    );
    await screen.findByRole('link', { name: 'Ana Ruiz' });
    expect(screen.getByTestId('relation-proposal')).toHaveTextContent(
      'Ana Ruiz colleague of Ben Ortiz'
    );
    expect(screen.queryByText(/^Context:/)).not.toBeInTheDocument();
  });

  it('shows "Unnamed contact" as plain text, not a link, while a name is unknown or the contact is gone', async () => {
    getBatch.mockResolvedValue({ success: true, data: [] });
    renderCard(proposal());
    await waitFor(() => expect(getBatch).toHaveBeenCalled());
    expect(screen.getAllByText('Unnamed contact')).toHaveLength(2);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('accepted: says the relationship is on both profiles', async () => {
    renderCard(proposal({ status: 'approved' }));
    expect(
      await screen.findByTestId('relation-proposal-outcome')
    ).toHaveTextContent('Accepted: the relationship is on both profiles.');
  });

  it('accepted as a duplicate: a no-op, worded like the 95.2 notice', async () => {
    renderCard(
      proposal({
        status: 'approved',
        payload: { ...proposal().payload, acceptedAsDuplicate: STORED },
      })
    );
    expect(
      await screen.findByTestId('relation-proposal-outcome')
    ).toHaveTextContent(
      'Accepted, nothing added. Already recorded: Ben Ortiz manages Ana Ruiz.'
    );
  });

  it('dismissed: says nothing was added', async () => {
    renderCard(proposal({ status: 'dismissed' }));
    expect(
      await screen.findByTestId('relation-proposal-outcome')
    ).toHaveTextContent('Dismissed: no relationship was added.');
  });

  it('renders no proposal line for a malformed payload', () => {
    renderCard(proposal({ payload: { fromId: 'ana' } }));
    expect(screen.queryByTestId('relation-proposal')).not.toBeInTheDocument();
  });
});

describe('showApprovalToast (Story 95.7)', () => {
  const t = (key: string, options?: Record<string, unknown>) =>
    options ? `${key} ${JSON.stringify(options)}` : key;
  const ts = (key: string) => `suggestions.${key}`;

  function toaster() {
    return { success: vi.fn(), info: vi.fn() };
  }

  it('says "Already recorded…" for a duplicate accepted as a no-op', () => {
    const toast = toaster();
    showApprovalToast(
      toast,
      { t, ts },
      { suggestion: { suggestionType: 'new_relation' }, duplicate: STORED }
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(
      'suggestions.relation.acceptedDuplicate',
      {
        description: expect.stringContaining(
          'contacts.relationships.duplicate'
        ),
      }
    );
    expect(toast.info.mock.calls[0][1].description).toContain('Ben Ortiz');
  });

  it('says the relationship was added for an accepted proposal', () => {
    const toast = toaster();
    showApprovalToast(
      toast,
      { t, ts },
      { suggestion: { suggestionType: 'new_relation' } }
    );
    expect(toast.success).toHaveBeenCalledWith(
      'suggestions.relation.acceptSuccess',
      { description: 'suggestions.relation.acceptDescription' }
    );
  });

  it('keeps the generic toast for every other kind', () => {
    const toast = toaster();
    showApprovalToast(
      toast,
      { t, ts },
      { suggestion: { suggestionType: 'contact' } }
    );
    expect(toast.success).toHaveBeenCalledWith('suggestions.approveSuccess', {
      description: 'suggestions.approveDescription',
    });
  });
});
