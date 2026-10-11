/**
 * CompanyTab tests — focused on the "View in Graph" wiring: clicking it must
 * center the graph on this contact and switch into graph mode, so that
 * selecting a contact quickly surfaces their company + coworkers.
 * Child components are mocked to isolate this orchestration behavior.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const mockUseLocation = vi.fn(() => ({ pathname: '/contacts/c1' }));
vi.mock('react-router-dom', () => ({
  useLocation: () => mockUseLocation(),
}));

const setGraphCenterEntity = vi.fn();
const switchToGraph = vi.fn();
vi.mock('../../../../src/renderer/src/stores/uiStore', () => ({
  useUIStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ setGraphCenterEntity, switchToGraph }),
}));

vi.mock(
  '../../../../src/renderer/src/components/ContactDetail/CompanyDetailsCard',
  () => ({
    CompanyDetailsCard: ({ onViewInGraph }: { onViewInGraph: () => void }) => (
      <button data-testid="mock-view-in-graph" onClick={onViewInGraph}>
        View in Graph
      </button>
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

vi.mock(
  '../../../../src/renderer/src/components/ContactDetail/LinkCompanyDialog',
  () => ({
    LinkCompanyDialog: () => <div data-testid="mock-link-dialog" />,
  })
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
  mockUseLocation.mockReturnValue({ pathname: '/contacts/c1' });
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
        t={mockT}
      />
    );

    fireEvent.click(screen.getByTestId('mock-view-in-graph'));

    expect(setGraphCenterEntity).toHaveBeenCalledWith('c1');
    expect(switchToGraph).toHaveBeenCalledWith('/contacts/c1');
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
        t={mockT}
      />
    );

    expect(screen.queryByTestId('mock-view-in-graph')).toBeNull();
    expect(screen.getByTestId('contact-no-company-empty-state')).toBeTruthy();
  });
});
