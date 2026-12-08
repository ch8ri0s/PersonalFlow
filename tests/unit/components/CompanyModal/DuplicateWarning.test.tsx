// @vitest-environment happy-dom
/** DuplicateWarning — company-add inline duplicate UI (was 12.5%). */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DuplicateWarning } from '../../../../src/renderer/src/components/CompanyModal/DuplicateWarning';
import type { DuplicateMatch } from '../../../../src/renderer/src/hooks/companies/useCompanyDuplicateCheck';

const translations = {
  duplicateWarning: 'A similar company already exists',
  useExisting: 'Use existing',
  createAnyway: 'Create anyway',
};

const match = (
  id: string,
  name: string,
  isExactMatch: boolean
): DuplicateMatch =>
  ({
    company: { id, name },
    isExactMatch,
    similarity: isExactMatch ? 1 : 0.8,
  }) as unknown as DuplicateMatch;

function setup(duplicates: DuplicateMatch[]) {
  const onUseExisting = vi.fn();
  const onCreateAnyway = vi.fn();
  const view = render(
    <DuplicateWarning
      duplicates={duplicates}
      onUseExisting={onUseExisting}
      onCreateAnyway={onCreateAnyway}
      translations={translations}
    />
  );
  return { onUseExisting, onCreateAnyway, user: userEvent.setup(), ...view };
}

describe('DuplicateWarning', () => {
  it('renders nothing without duplicates', () => {
    const { container } = setup([]);
    expect(container).toBeEmptyDOMElement();
  });

  it('announces itself as an alert with the warning copy', () => {
    setup([match('1', 'Acme', true)]);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveAttribute('aria-live', 'polite');
    expect(
      within(alert).getByText(translations.duplicateWarning)
    ).toBeVisible();
  });

  it('shows the exact match with its badge and "use existing" selects that company', async () => {
    const { user, onUseExisting } = setup([match('1', 'Acme', true)]);
    const row = screen.getByTestId('exact-match-item');
    expect(within(row).getByText('Acme')).toBeVisible();
    expect(within(row).getByText('Exact match')).toBeVisible();

    await user.click(screen.getByTestId('use-existing-button'));
    expect(onUseExisting).toHaveBeenCalledWith({ id: '1', name: 'Acme' });
  });

  it('lists similar matches (max 3) and each can be chosen', async () => {
    const { user, onUseExisting } = setup([
      match('1', 'Acme Inc', false),
      match('2', 'Acme Ltd', false),
      match('3', 'Acme GmbH', false),
      match('4', 'Acme SA', false),
    ]);
    expect(screen.queryByTestId('exact-match-item')).not.toBeInTheDocument();
    const rows = screen.getAllByTestId('similar-match-item');
    expect(rows).toHaveLength(3);
    expect(screen.queryByText('Acme SA')).not.toBeInTheDocument();

    await user.click(
      within(rows[1]).getByRole('button', { name: 'Use existing' })
    );
    expect(onUseExisting).toHaveBeenCalledWith({ id: '2', name: 'Acme Ltd' });
  });

  it('shows exact and similar sections together', () => {
    setup([match('1', 'Acme', true), match('2', 'Acme Ltd', false)]);
    expect(screen.getByTestId('exact-match-item')).toBeVisible();
    expect(screen.getAllByTestId('similar-match-item')).toHaveLength(1);
  });

  it('"create anyway" fires its callback and selects nothing', async () => {
    const { user, onCreateAnyway, onUseExisting } = setup([
      match('1', 'Acme', true),
    ]);
    await user.click(screen.getByTestId('create-anyway-button'));
    expect(onCreateAnyway).toHaveBeenCalledTimes(1);
    expect(onUseExisting).not.toHaveBeenCalled();
  });
});
