// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11.2 — UI: AC-015 (table column), AC-016 (header chip + reasons),
 * accessibility (text + icon + aria-label, never color alone).
 * Uses the real en.json copy so a missing key fails the test.
 */
import React from 'react';
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import i18n from 'i18next';
import en from '../../../../src/renderer/src/i18n/locales/en.json';
import type { RelationshipStrength } from '../../../../src/renderer/src/ipc/operations/strengthOperations';

const mockClient = vi.hoisted(() => ({
  get: vi.fn(),
  recompute: vi.fn(),
  list: vi.fn(),
}));
vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  strengthClient: mockClient,
}));

import { buildStrengthReasons } from '../../../../src/renderer/src/components/RelationshipStrength/strengthReasons';
import { StrengthBadge } from '../../../../src/renderer/src/components/RelationshipStrength/StrengthBadge';
import { RelationshipStrengthChip } from '../../../../src/renderer/src/components/RelationshipStrength/RelationshipStrengthChip';
import { buildStrengthColumn } from '../../../../src/renderer/src/components/ContactTable/strengthColumn';

const row = (
  over: Partial<RelationshipStrength> = {}
): RelationshipStrength => ({
  contactId: 'c1',
  score: 87,
  band: 'strong',
  recency: 1,
  frequency: 0.73,
  mix: 0.15,
  coattend: 0,
  daysSinceLast: 0,
  interactions12m: 14,
  lastInteractionAt: '2026-10-18T00:00:00.000Z',
  hasEmail12m: true,
  hasCalendar12m: true,
  meetingCount: 0,
  formulaVersion: 1,
  computedAt: 1,
  ...over,
});

const t = (key: string, opts?: Record<string, unknown>) =>
  i18n.t(key, opts) as string;

beforeAll(() => {
  i18n.addResourceBundle(
    'en',
    'translation',
    { relationshipStrength: en.relationshipStrength },
    true,
    true
  );
});

describe('buildStrengthReasons', () => {
  it('names last-met, interaction count, channel mix and meetings', () => {
    const reasons = buildStrengthReasons(
      row({ daysSinceLast: 3, interactions12m: 14, meetingCount: 2 }),
      t
    );
    expect(reasons).toEqual([
      'Last interaction 3 days ago',
      '14 interactions in the last 12 months',
      'Both email and calendar contact (bonus)',
      '2 shared meetings',
    ]);
  });

  it('uses the today wording and singular forms', () => {
    const reasons = buildStrengthReasons(
      row({
        daysSinceLast: 0,
        interactions12m: 1,
        mix: 0,
        meetingCount: 1,
      }),
      t
    );
    expect(reasons).toEqual([
      'Last interaction today',
      '1 interaction in the last 12 months',
      '1 shared meeting',
    ]);
    expect(buildStrengthReasons(row({ daysSinceLast: 1, mix: 0 }), t)[0]).toBe(
      'Last interaction 1 day ago'
    );
  });

  it('says so when there is no interaction at all', () => {
    expect(
      buildStrengthReasons(
        row({
          daysSinceLast: null,
          interactions12m: 0,
          mix: 0,
          meetingCount: 0,
          band: 'none',
          score: 0,
        }),
        t
      )
    ).toEqual(['No interaction recorded']);
  });
});

describe('StrengthBadge (never color alone)', () => {
  it.each([
    ['strong', 'Strong'],
    ['good', 'Good'],
    ['weak', 'Weak'],
    ['cold', 'Neglected'],
    ['none', 'No interactions'],
  ] as const)('%s renders visible text and an aria-label', (band, label) => {
    render(<StrengthBadge strength={row({ band, score: 42 })} />);
    const badge = screen.getByTestId('strength-badge');
    expect(badge).toHaveTextContent(label);
    expect(badge).toHaveTextContent('42');
    expect(badge).toHaveAttribute(
      'aria-label',
      `Relationship strength 42 out of 100, ${label}`
    );
    expect(badge.querySelector('svg')).not.toBeNull();
    expect(badge.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('strength table column (AC-015)', () => {
  const contact = { id: 'c1' } as any;

  it('has id "strength" (the DB order key) and a localized header', () => {
    const col: any = buildStrengthColumn(t, new Map());
    expect(col.id).toBe('strength');
    expect(col.header).toBe('Strength');
  });

  it('renders the badge for a scored contact', () => {
    const col: any = buildStrengthColumn(
      t,
      new Map([['c1', row({ band: 'good', score: 55 })]])
    );
    render(<>{col.cell({ row: { original: contact } })}</>);
    expect(screen.getByTestId('strength-badge')).toHaveTextContent('Good');
    expect(
      screen.getByTestId('virtualized-contact-table-strength-c1')
    ).toBeInTheDocument();
  });

  it('shows "Not scored yet" for a contact without a score', () => {
    const col: any = buildStrengthColumn(t, new Map());
    render(<>{col.cell({ row: { original: contact } })}</>);
    const cell = screen.getByTestId('virtualized-contact-table-strength-c1');
    expect(cell).toHaveTextContent('Not scored yet');
    expect(cell).toHaveAttribute('aria-label', 'Not scored yet');
  });

  it('exposes the score to the accessor (client-side fallbacks)', () => {
    const col: any = buildStrengthColumn(
      t,
      new Map([['c1', row({ score: 9 })]])
    );
    expect(col.accessorFn(contact)).toBe(9);
    expect(col.accessorFn({ id: 'zzz' })).toBeNull();
  });
});

describe('RelationshipStrengthChip (AC-016)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockClient.get.mockResolvedValue({ success: true, data: row() });
    mockClient.recompute.mockResolvedValue({
      success: true,
      data: row({ score: 91 }),
    });
  });

  it('renders nothing while there is no stored score', async () => {
    mockClient.get.mockResolvedValue({ success: true, data: null });
    const { container } = render(<RelationshipStrengthChip contactId="c1" />);
    await waitFor(() => expect(mockClient.get).toHaveBeenCalled());
    expect(
      container.querySelector('[data-testid="strength-badge"]')
    ).toBeNull();
  });

  it('shows the score chip with an accessible name and reveals the reasons on click', async () => {
    render(<RelationshipStrengthChip contactId="c1" />);
    const chip = await screen.findByRole('button', {
      name: 'Relationship strength 87 out of 100, Strong. Show the reasons.',
    });
    expect(chip).toHaveTextContent('Strong');
    expect(screen.queryByText('Why this score')).toBeNull();
    fireEvent.click(chip);
    expect(await screen.findByText('Why this score')).toBeInTheDocument();
    expect(
      screen.getByText('14 interactions in the last 12 months')
    ).toBeInTheDocument();
    expect(screen.getByText('Last interaction today')).toBeInTheDocument();
  });

  it('recompute button refreshes the score', async () => {
    render(<RelationshipStrengthChip contactId="c1" />);
    fireEvent.click(await screen.findByTestId('strength-chip-trigger'));
    fireEvent.click(await screen.findByRole('button', { name: 'Recompute' }));
    await waitFor(() =>
      expect(mockClient.recompute).toHaveBeenCalledWith({ contactId: 'c1' })
    );
    await waitFor(() =>
      expect(screen.getByTestId('strength-badge')).toHaveTextContent('91')
    );
  });
});
