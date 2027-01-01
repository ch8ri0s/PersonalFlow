// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 95.3 — the contact header carries the "I know them" switch, showing
 * the stored state. Heavy siblings (tabs, dialogs, LinkedIn column) are
 * stubbed; the switch and its hook are real over a mocked typed client.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';

const h = vi.hoisted(() => ({
  getKnownPersonally: vi.fn(),
  setKnownPersonally: vi.fn(),
}));

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  kgRelationClient: {
    getKnownPersonally: h.getKnownPersonally,
    setKnownPersonally: h.setKnownPersonally,
  },
}));
vi.mock('../../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));
vi.mock('../../../../../src/renderer/src/services/UnifiedDataService', () => ({
  dataService: { subscribe: () => () => {} },
}));
vi.mock('../../../../../src/renderer/src/hooks/app/useHiddenSources', () => ({
  useHiddenSources: () => ({ isHidden: () => true }),
}));
vi.mock(
  '../../../../../src/renderer/src/components/DetailPage/DetailPageHeader',
  () => ({
    DetailPageHeader: ({
      children,
      'data-testid': testId,
    }: {
      children: React.ReactNode;
      'data-testid'?: string;
    }) => <header data-testid={testId}>{children}</header>,
    EntityCard: ({ name }: { name: string }) => <h1>{name}</h1>,
  })
);
vi.mock(
  '../../../../../src/renderer/src/components/ContactDetail/contactDetailHeaderActions',
  () => ({ buildContactDetailHeaderActions: () => [] })
);
vi.mock(
  '../../../../../src/renderer/src/components/ContactDetail/ContactDetailTabs',
  () => ({ ContactDetailTabs: () => null })
);
vi.mock(
  '../../../../../src/renderer/src/components/ContactDetail/ContactDeleteDialog',
  () => ({ ContactDeleteDialog: () => null })
);
vi.mock(
  '../../../../../src/renderer/src/components/ContactDetail/LinkCompanyDialog',
  () => ({ LinkCompanyDialog: () => null })
);
vi.mock('../../../../../src/renderer/src/components/ContactModal', () => ({
  ContactModal: () => null,
}));
vi.mock('../../../../../src/renderer/src/components/CompanyDetail', () => ({
  NoteEditorDialog: () => null,
}));
vi.mock(
  '../../../../../src/renderer/src/components/RelationshipStrength',
  () => ({ RelationshipStrengthChip: () => null })
);
vi.mock(
  '../../../../../src/renderer/src/components/ContactDetail/linkedin/usePaneIconOnly',
  () => ({ usePaneIconOnly: () => false })
);

import {
  ContactDetailLoadedView,
  type ContactDetailLoadedViewModel,
} from '../../../../../src/renderer/src/components/ContactDetail/ContactDetailLoadedView';

const CONTACT_ID = 'c-1';

function model(): ContactDetailLoadedViewModel {
  const noop = vi.fn();
  return {
    contactId: CONTACT_ID,
    contact: { id: CONTACT_ID, firstName: 'Ada', lastName: 'Lovelace' },
    displayName: 'Ada Lovelace',
    t: (key: string) => key,
    onRefresh: vi.fn().mockResolvedValue(undefined),
    onCompanyLinked: vi.fn().mockResolvedValue(undefined),
    onNameSave: vi.fn().mockResolvedValue(undefined),
    onJobTitleSave: vi.fn().mockResolvedValue(undefined),
    setContact: noop,
    company: null,
    lastInteraction: null,
    jobTitle: undefined,
    activeTab: 'overview',
    notes: [],
  } as unknown as ContactDetailLoadedViewModel;
}

describe('ContactDetailLoadedView — "I know them" (Story 95.3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the switch in the header, checked for a marked contact', async () => {
    h.getKnownPersonally.mockResolvedValue({
      success: true,
      data: { contactId: CONTACT_ID, knownPersonally: true },
    });

    render(<ContactDetailLoadedView model={model()} />);

    const header = screen.getByTestId('contact-detail-header');
    const control = within(header).getByTestId('know-personally-switch');
    await waitFor(() =>
      expect(control).toHaveAttribute('aria-checked', 'true')
    );
    expect(h.getKnownPersonally).toHaveBeenCalledWith({
      contactId: CONTACT_ID,
    });
  });
});
