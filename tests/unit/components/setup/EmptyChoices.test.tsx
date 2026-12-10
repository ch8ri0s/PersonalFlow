// SPDX-License-Identifier: EUPL-1.2
/**
 * EmptyChoices (Story 90.8, DESIGN › empty-choices): a list named by its own
 * heading, compact rows (36px tile, no shadow), centred at the 480px setup
 * pane width, data only.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  EmptyChoices,
  type EmptyChoice,
} from '../../../../src/renderer/src/components/setup';

function makeChoices(): EmptyChoice[] {
  return [
    {
      id: 'importFile',
      title: 'Import a file',
      detail: 'A CSV or vCard file.',
      icon: <svg data-testid="icon-import" />,
      onActivate: vi.fn(),
    },
    {
      id: 'createContact',
      title: 'Create a contact',
      detail: "Type in one person's details.",
      icon: <svg data-testid="icon-create" />,
      note: 'A note',
      onActivate: vi.fn(),
    },
  ];
}

describe('EmptyChoices', () => {
  it('renders a list named by its heading, with one row per choice in order', () => {
    render(
      <EmptyChoices
        heading="No contacts yet"
        description="Bring your contacts in."
        choices={makeChoices()}
      />
    );

    expect(
      screen.getByRole('heading', { name: 'No contacts yet' })
    ).toBeInTheDocument();
    expect(screen.getByText('Bring your contacts in.')).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'No contacts yet' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(
      within(list).getByRole('button', { name: 'Import a file' })
    ).toBeInTheDocument();
    expect(
      within(list).getByRole('button', { name: 'Create a contact' })
    ).toBeInTheDocument();
    const names = within(list)
      .getAllByRole('button')
      .map((b) => b.textContent ?? '');
    expect(names[0]).toContain('Import a file');
    expect(names[1]).toContain('Create a contact');
  });

  it('draws compact rows: a 36px tile and no shadow, idle by default', () => {
    render(<EmptyChoices heading="No contacts yet" choices={makeChoices()} />);

    for (const item of screen.getAllByRole('listitem')) {
      expect(item).not.toHaveClass('shadow-setup-row');
      expect(item).toHaveAttribute('data-state', 'idle');
    }
    const tile = screen.getByTestId('icon-import').parentElement;
    expect(tile).toHaveClass('size-[36px]');
  });

  it('is centred and capped at the setup pane width', () => {
    render(<EmptyChoices heading="No contacts yet" choices={makeChoices()} />);

    const root = screen.getByTestId('empty-choices');
    expect(root).toHaveClass('max-w-setup-pane-width');
    expect(root).toHaveClass('mx-auto');
  });

  it('activates the choice the user picks', async () => {
    const choices = makeChoices();
    render(<EmptyChoices heading="No contacts yet" choices={choices} />);

    await userEvent.click(
      screen.getByRole('button', { name: 'Create a contact' })
    );

    expect(choices[1].onActivate).toHaveBeenCalledTimes(1);
    expect(choices[0].onActivate).not.toHaveBeenCalled();
  });

  it('passes a row state through (Epic 93 feeds live states)', () => {
    const choices = makeChoices();
    choices[0] = {
      ...choices[0],
      state: 'done',
      status: { words: '12 contacts added' },
    };
    render(<EmptyChoices heading="No contacts yet" choices={choices} />);

    expect(screen.getAllByRole('listitem')[0]).toHaveAttribute(
      'data-state',
      'done'
    );
    expect(screen.getByText('12 contacts added')).toBeInTheDocument();
  });
});
