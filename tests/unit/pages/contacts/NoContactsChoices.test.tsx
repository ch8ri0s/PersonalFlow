// SPDX-License-Identifier: EUPL-1.2
/**
 * NoContactsChoices (Story 90.8): step 1's ways in as compact rows — Apple
 * Contacts on macOS only (absent, not disabled, elsewhere), Import a file,
 * Create a contact — with in-app actions, and `emptyChoices.*` copy worded as
 * `onboarding.contacts.*`.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import en from '../../../../src/renderer/src/i18n/locales/en.json';
import fr from '../../../../src/renderer/src/i18n/locales/fr.json';

const platform = vi.hoisted(() => ({ mac: true }));
vi.mock('../../../../src/renderer/src/utils/platform', () => ({
  isMac: () => platform.mac,
}));
const navigateClassic = vi.hoisted(() => vi.fn());
vi.mock(
  '../../../../src/renderer/src/components/RelationshipGraph/useGraphShellNavigation',
  () => ({ useGraphShellNavigation: () => navigateClassic })
);

import { NoContactsChoices } from '../../../../src/renderer/src/pages/contacts/NoContactsChoices';

function renderChoices(onCreateContact = vi.fn()) {
  render(<NoContactsChoices onCreateContact={onCreateContact} />);
  return { onCreateContact };
}

const rowTitles = () =>
  within(screen.getByRole('list', { name: 'No contacts yet' }))
    .getAllByRole('button')
    .map((button) => button.querySelector('[id$="-title"]')?.textContent);

describe('NoContactsChoices', () => {
  beforeEach(() => {
    platform.mac = true;
    navigateClassic.mockClear();
  });

  it('macOS: three compact rows in step 1 order, named by the heading', () => {
    renderChoices();

    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(rowTitles()).toEqual([
      'Apple Contacts',
      'Import a file',
      'Create a contact',
    ]);
    for (const item of screen.getAllByRole('listitem')) {
      expect(item).not.toHaveClass('shadow-setup-row');
    }
    // The export note is the non-mac import row's only.
    expect(
      screen.queryByText(en.emptyChoices.importFile.exportNote)
    ).not.toBeInTheDocument();
  });

  it('elsewhere: the Apple row is absent (not disabled) and the import row has the export note', () => {
    platform.mac = false;
    renderChoices();

    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(rowTitles()).toEqual(['Import a file', 'Create a contact']);
    expect(
      screen.queryByRole('button', { name: 'Apple Contacts' })
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(en.emptyChoices.importFile.exportNote)
    ).toBeInTheDocument();
  });

  it('Import a file navigates to /import-contacts', async () => {
    renderChoices();

    await userEvent.click(
      screen.getByRole('button', { name: 'Import a file' })
    );

    expect(navigateClassic).toHaveBeenCalledWith('/import-contacts');
  });

  it('Apple Contacts navigates to /settings (the step-1 interim, DW-760)', async () => {
    renderChoices();

    await userEvent.click(
      screen.getByRole('button', { name: 'Apple Contacts' })
    );

    expect(navigateClassic).toHaveBeenCalledWith('/settings');
  });

  it('Create a contact calls the host entry and stays on the page', async () => {
    const { onCreateContact } = renderChoices();

    await userEvent.click(
      screen.getByRole('button', { name: 'Create a contact' })
    );

    expect(onCreateContact).toHaveBeenCalledTimes(1);
    expect(onCreateContact).toHaveBeenCalledWith();
    expect(navigateClassic).not.toHaveBeenCalled();
  });
});

describe('emptyChoices.* locale parity with onboarding.contacts.*', () => {
  const IDS = ['appleContacts', 'importFile', 'createContact'] as const;

  it.each([
    ['en', en],
    ['fr', fr],
  ])('%s: same title and detail as step 1', (_locale, catalog) => {
    for (const id of IDS) {
      expect(catalog.emptyChoices[id].title).toBe(
        catalog.onboarding.contacts[id].title
      );
      expect(catalog.emptyChoices[id].detail).toBe(
        catalog.onboarding.contacts[id].detail
      );
    }
    expect(catalog.emptyChoices.importFile.exportNote).toBe(
      catalog.onboarding.contacts.importFile.exportNote
    );
    expect(catalog.emptyChoices.heading.length).toBeGreaterThan(0);
    expect(catalog.emptyChoices.description.length).toBeGreaterThan(0);
  });

  it('the Company-mode graph card names no LinkedIn in either locale', () => {
    for (const catalog of [en, fr]) {
      const card = catalog.graphMode.emptyState.workRelationships;
      expect(Object.values(card).join(' ')).not.toMatch(/linkedin/i);
    }
  });
});
