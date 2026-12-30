// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 95.5 — "How can I reach someone at {org}?" is mounted at the top of
 * the company's Contacts tab, above the employee list, with the company as
 * its target, and remounts for another company (never its paths).
 */
import React, { useEffect } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

const mounts = vi.hoisted(() => ({ ids: [] as string[] }));

vi.mock(
  '../../../../../src/renderer/src/components/ContactDetail/introPaths/IntroPathCard',
  () => ({
    IntroPathCard: ({
      target,
    }: {
      target: { kind: string; id: string; name: string };
    }) => {
      useEffect(() => {
        mounts.ids.push(target.id);
      }, []);
      return (
        <div data-testid="intro-card">{`${target.kind}:${target.id}:${target.name}`}</div>
      );
    },
  })
);
vi.mock(
  '../../../../../src/renderer/src/components/CompanyDetail/tabs/CompanyContactsTab',
  () => ({ CompanyContactsTab: () => <div data-testid="employee-list" /> })
);
vi.mock(
  '../../../../../src/renderer/src/components/CompanyDetail/tabs/CompanyInfoTab',
  () => ({ CompanyInfoTab: () => null })
);
vi.mock(
  '../../../../../src/renderer/src/components/CompanyDetail/tabs/CompanyNotesTab',
  () => ({ CompanyNotesTab: () => null })
);
vi.mock(
  '../../../../../src/renderer/src/components/tasks/RecordTasksTab',
  () => ({ RecordTasksTab: () => null })
);

import { CompanyDetailTabs } from '../../../../../src/renderer/src/components/CompanyDetail/CompanyDetailTabs';
import type { Company } from '../../../../../src/renderer/src/types/domain/company';

const company = (id: string, name: string) => ({ id, name }) as Company;

const tabs = (target: Company) => (
  <CompanyDetailTabs
    activeTab="contacts"
    setActiveTab={vi.fn()}
    company={target}
    setCompany={vi.fn()}
    contacts={[]}
    currentContacts={[]}
    formerContacts={[]}
    totalCurrent={0}
    totalFormer={0}
    notes={[]}
    isLoadingNotes={false}
    onAddContact={vi.fn()}
    onContactClick={vi.fn()}
    onAddNote={vi.fn()}
    onEditNote={vi.fn()}
    onNoteDeleted={vi.fn()}
  />
);

beforeEach(() => {
  mounts.ids = [];
});

describe('CompanyDetailTabs — intro paths (Story 95.5)', () => {
  it('mounts the company card above the employee list', () => {
    render(tabs(company('company-acme', 'Acme')));

    const card = screen.getByTestId('intro-card');
    expect(card).toHaveTextContent('company:company-acme:Acme');
    expect(
      card.compareDocumentPosition(screen.getByTestId('employee-list')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('remounts the card for another company', () => {
    const { rerender } = render(tabs(company('company-acme', 'Acme')));
    rerender(tabs(company('company-globex', 'Globex')));

    expect(mounts.ids).toEqual(['company-acme', 'company-globex']);
    expect(screen.getByTestId('intro-card')).toHaveTextContent(
      'company:company-globex:Globex'
    );
  });
});
