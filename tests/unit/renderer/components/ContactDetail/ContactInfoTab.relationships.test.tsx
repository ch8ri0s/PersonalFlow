// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 95.2 — the Information tab mounts the Relationships card for the open
 * contact and the card reads that contact's relations.
 * Story 95.4 — it mounts the intro-path card, keyed by contact.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const { listForContact, findAllPaths, getKnownPersonally } = vi.hoisted(() => ({
  listForContact: vi.fn(async () => ({ success: true, data: [] })),
  findAllPaths: vi.fn(async () => ({
    success: true,
    data: {
      paths: [],
      found: false,
      totalPathsFound: 0,
      askFirstId: null,
      alreadyKnown: false,
      noOrigins: false,
    },
  })),
  getKnownPersonally: vi.fn(async () => ({
    success: true,
    data: { knownPersonally: false },
  })),
}));

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  contactEntityClient: { markVerified: vi.fn() },
  kgRelationClient: { listForContact, getKnownPersonally },
  searchClient: { fullText: vi.fn(), findAllPaths },
  entityDirectClient: { getBatch: vi.fn() },
}));
vi.mock('../../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));
vi.mock(
  '../../../../../src/renderer/src/hooks/contacts/useContactInlineEdit',
  () => ({ useContactInlineEdit: () => ({ updateField: vi.fn() }) })
);
vi.mock('../../../../../src/renderer/src/components/ContactMethods', () => ({
  ContactMethodsList: () => <div data-testid="contact-methods" />,
}));
vi.mock(
  '../../../../../src/renderer/src/components/ContactDetail/components/TagsDisplay',
  () => ({ TagsDisplay: () => <div data-testid="tags-display" /> })
);
vi.mock('../../../../../src/renderer/src/services/UnifiedDataService', () => ({
  dataService: { subscribe: () => () => undefined },
}));
vi.mock('../../../../../src/renderer/src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { ContactInfoTab } from '../../../../../src/renderer/src/components/ContactDetail/tabs/ContactInfoTab';
import type { Contact } from '../../../../../src/renderer/src/types/domain/contact';

describe('ContactInfoTab — Relationships card (Story 95.2)', () => {
  it('renders the card and lists the open contact’s relations', async () => {
    const contact = {
      id: 'c1',
      firstName: 'Ada',
      lastName: 'Lovelace',
    } as Contact;
    render(
      <MemoryRouter>
        <ContactInfoTab contact={contact} setContact={vi.fn()} contactId="c1" />
      </MemoryRouter>
    );

    expect(
      screen.getByTestId('contact-relationships-card')
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(listForContact).toHaveBeenCalledWith({ contactId: 'c1' })
    );
    expect(await screen.findByText('No relationships yet')).toBeInTheDocument();
  });

  it('mounts the intro-path card, reset when another contact opens (Story 95.4)', async () => {
    const ada = { id: 'c1', firstName: 'Ada', lastName: 'Lovelace' } as Contact;
    const bob = { id: 'c2', firstName: 'Bob', lastName: 'Ross' } as Contact;
    const view = (contact: Contact) => (
      <MemoryRouter>
        <ContactInfoTab
          contact={contact}
          setContact={vi.fn()}
          contactId={contact.id}
        />
      </MemoryRouter>
    );
    const { rerender } = render(view(ada));

    const card = screen.getByTestId('intro-path-card');
    expect(card).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'How can I reach Ada Lovelace?' })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Find a way' }));
    expect(
      await screen.findByText('No path within 4 introductions.', {
        selector: 'p',
      })
    ).toBeInTheDocument();
    expect(findAllPaths).toHaveBeenCalledTimes(1);

    rerender(view(bob));

    expect(
      await screen.findByRole('heading', { name: 'How can I reach Bob Ross?' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Find a way' })).toBeVisible();
    expect(
      screen.queryByText('No path within 4 introductions.', { selector: 'p' })
    ).toBeNull();
    expect(findAllPaths).toHaveBeenCalledTimes(1);
  });
});
