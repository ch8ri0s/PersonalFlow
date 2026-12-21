/**
 * CompanyTab tests — focused on the "View in Graph" wiring: clicking it must
 * center the graph on this contact and switch into graph mode, so that
 * selecting a contact quickly surfaces their company + coworkers. Entering
 * Graph mode takes no route and never navigates (Story 86.9).
 * Child components are mocked to isolate this orchestration behavior.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const setGraphCenterEntity = vi.fn();
const switchToGraph = vi.fn();
vi.mock('../../../../src/renderer/src/stores/uiStore', () => ({
  useUIStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ setGraphCenterEntity, switchToGraph }),
}));

vi.mock(
  '../../../../src/renderer/src/components/ContactDetail/CompanyDetailsCard',
  () => ({
    CompanyDetailsCard: ({
      onViewInGraph,
      onChangeCompany,
    }: {
      onViewInGraph: () => void;
      onChangeCompany: () => void;
    }) => (
      <>
        <button data-testid="mock-view-in-graph" onClick={onViewInGraph}>
          View in Graph
        </button>
        <button data-testid="mock-change-company" onClick={onChangeCompany}>
          Change company
        </button>
      </>
    ),
  })
);

vi.mock('../../../../src/renderer/src/components/Employment', () => ({
  EmploymentHistoryCard: () => <div data-testid="mock-employment-history" />,
  CoworkersCard: () => <div data-testid="mock-coworkers" />,
}));

vi.mock('../../../../src/renderer/src/components/Connections', () => ({
  ContactConnectionsSection: () => <div data-testid="mock-connections" />,
}));

// Guards the Story 49.3 lift: CompanyTab must not mount its own dialog.
const { mockLinkCompanyDialog } = vi.hoisted(() => ({
  mockLinkCompanyDialog: vi.fn(() => null),
}));
vi.mock(
  '../../../../src/renderer/src/components/ContactDetail/LinkCompanyDialog',
  () => ({ LinkCompanyDialog: mockLinkCompanyDialog })
);

import { CompanyTab } from '../../../../src/renderer/src/components/ContactDetail/CompanyTab';
import type { Company } from '../../../../src/renderer/src/types/entities';
import type { Contact } from '../../../../src/renderer/src/types/contacts';

const mockT = (key: string): string => key;

const company: Company = { id: 'acme', name: 'Acme Corp' } as Company;
const contact: Contact = { id: 'c1' } as Contact;

beforeEach(() => {
  setGraphCenterEntity.mockClear();
  switchToGraph.mockClear();
});

describe('CompanyTab — View in Graph wiring', () => {
  it('centers the graph on the contact and switches to graph mode on click', () => {
    render(
      <CompanyTab
        contactId="c1"
        contact={contact}
        company={company}
        employment={null}
        employmentHistory={[]}
        onRefresh={vi.fn()}
        onLinkCompany={vi.fn()}
        t={mockT}
      />
    );

    fireEvent.click(screen.getByTestId('mock-view-in-graph'));

    expect(setGraphCenterEntity).toHaveBeenCalledWith('c1');
    expect(switchToGraph).toHaveBeenCalledExactlyOnceWith();
  });

  it('does not render the company card (or its View in Graph action) when there is no company', () => {
    render(
      <CompanyTab
        contactId="c1"
        contact={contact}
        company={null}
        employment={null}
        employmentHistory={[]}
        onRefresh={vi.fn()}
        onLinkCompany={vi.fn()}
        t={mockT}
      />
    );

    expect(screen.queryByTestId('mock-view-in-graph')).toBeNull();
    expect(screen.getByTestId('contact-no-company-empty-state')).toBeTruthy();
  });
});

// Story 49.3: the LinkCompanyDialog moved to the page so the Profile Gaps panel
// can open the same instance; CompanyTab now only asks the host to open it.
describe('CompanyTab — page-level LinkCompanyDialog', () => {
  it('asks the host to open the dialog from the no-company empty state', () => {
    const onLinkCompany = vi.fn();
    render(
      <CompanyTab
        contactId="c1"
        contact={contact}
        company={null}
        employment={null}
        employmentHistory={[]}
        onRefresh={vi.fn()}
        onLinkCompany={onLinkCompany}
        t={mockT}
      />
    );

    fireEvent.click(screen.getByText('contacts.linkToCompany'));

    expect(onLinkCompany).toHaveBeenCalledTimes(1);
  });

  it('asks the host to open the dialog from "change company"', () => {
    const onLinkCompany = vi.fn();
    render(
      <CompanyTab
        contactId="c1"
        contact={contact}
        company={company}
        employment={null}
        employmentHistory={[]}
        onRefresh={vi.fn()}
        onLinkCompany={onLinkCompany}
        t={mockT}
      />
    );

    fireEvent.click(screen.getByTestId('mock-change-company'));

    expect(onLinkCompany).toHaveBeenCalledTimes(1);
  });

  it('renders no LinkCompanyDialog of its own (the page owns the only one)', () => {
    render(
      <CompanyTab
        contactId="c1"
        contact={contact}
        company={null}
        employment={null}
        employmentHistory={[]}
        onRefresh={vi.fn()}
        onLinkCompany={vi.fn()}
        t={mockT}
      />
    );

    expect(mockLinkCompanyDialog).not.toHaveBeenCalled();
    expect(screen.queryByTestId('mock-link-dialog')).toBeNull();
  });
});
