// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 95.2 — the Information tab mounts the Relationships card for the open
 * contact and the card reads that contact's relations.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const { listForContact } = vi.hoisted(() => ({
  listForContact: vi.fn(async () => ({ success: true, data: [] })),
}));

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  contactEntityClient: { markVerified: vi.fn() },
  kgRelationClient: { listForContact },
  searchClient: { fullText: vi.fn() },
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
});
