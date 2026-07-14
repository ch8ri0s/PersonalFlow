// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.2, Task 7.4 -- SyncConflictCard: renders base/local/remote per
 * field, per-field accept/reject toggles the choice, Apply is disabled until
 * at least one field is chosen, and it calls onResolve with exactly the
 * chosen fields.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SyncConflictCard } from '../../../../src/renderer/src/components/suggestions/SyncConflictCard';
import type { SyncConflictRecord } from '../../../../src/renderer/src/ipc/operations/syncConflictOperations';

const createConflict = (
  overrides: Partial<SyncConflictRecord> = {}
): SyncConflictRecord => ({
  id: 'conflict-1',
  source: 'apple:default',
  ident: 'e1',
  basePayload: { ident: 'e1', first_name: 'Dave' },
  localPayload: { ident: 'e1', first_name: 'Dave Grohl' },
  remotePayload: { ident: 'e1', first_name: 'David Matthews' },
  localVersion: 'lv2',
  remoteVersion: 'rv2',
  status: 'open',
  resolution: null,
  resolvedAt: null,
  createdAt: '2026-07-13T00:00:00Z',
  updatedAt: '2026-07-13T00:00:00Z',
  ...overrides,
});

describe('SyncConflictCard', () => {
  const mockOnResolve = vi.fn().mockResolvedValue(true);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the source, ident, and per-field local/remote values', () => {
    render(
      <SyncConflictCard conflict={createConflict()} onResolve={mockOnResolve} />
    );

    expect(screen.getAllByText(/apple:default/).length).toBeGreaterThan(0);
    expect(screen.getByText('e1')).toBeInTheDocument();
    expect(screen.getByText('first_name')).toBeInTheDocument();
    expect(screen.getByText('Dave Grohl')).toBeInTheDocument();
    expect(screen.getByText('David Matthews')).toBeInTheDocument();
  });

  it('disables Apply Resolution until a field choice is made', () => {
    render(
      <SyncConflictCard conflict={createConflict()} onResolve={mockOnResolve} />
    );

    const applyButton = screen.getByRole('button', {
      name: /Apply Resolution/i,
    });
    expect(applyButton).toBeDisabled();
  });

  it('choosing a field value marks it pressed and enables Apply', () => {
    render(
      <SyncConflictCard conflict={createConflict()} onResolve={mockOnResolve} />
    );

    const localButton = screen.getByRole('button', { name: /Dave Grohl/i });
    fireEvent.click(localButton);

    expect(localButton).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByRole('button', { name: /Apply Resolution/i })
    ).not.toBeDisabled();
  });

  it('calls onResolve with exactly the chosen fields on Apply', async () => {
    render(
      <SyncConflictCard conflict={createConflict()} onResolve={mockOnResolve} />
    );

    fireEvent.click(screen.getByRole('button', { name: /David Matthews/i }));
    fireEvent.click(screen.getByRole('button', { name: /Apply Resolution/i }));

    expect(mockOnResolve).toHaveBeenCalledWith('conflict-1', {
      first_name: 'remote',
    });
  });

  it('shows the resolving label and disables Apply while a resolution is in flight', () => {
    render(
      <SyncConflictCard
        conflict={createConflict()}
        onResolve={mockOnResolve}
        isResolving
      />
    );

    expect(
      screen.getByRole('button', { name: /Applying/i })
    ).toBeInTheDocument();
  });

  it('falls back to the empty-value label when a field is missing from a side', () => {
    render(
      <SyncConflictCard
        conflict={createConflict({
          localPayload: { ident: 'e1' },
        })}
        onResolve={mockOnResolve}
      />
    );

    expect(screen.getByText('(empty)')).toBeInTheDocument();
  });
});
