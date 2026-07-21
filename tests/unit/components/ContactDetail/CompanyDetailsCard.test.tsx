/**
 * CompanyDetailsCard tests — the linked-company card extracted from
 * CompanyTab.tsx, including the "View in Graph" and "Change Company" header
 * actions.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CompanyDetailsCard } from '../../../../src/renderer/src/components/ContactDetail/CompanyDetailsCard';
import type { Company } from '../../../../src/renderer/src/types/entities';
import type { Contact } from '../../../../src/renderer/src/types/contacts';

const mockT = (key: string): string => {
  const m: Record<string, string> = {
    'contacts.companyDetails': 'Company Details',
    'contacts.viewInGraph': 'View in Graph',
    'contacts.changeCompany': 'Change Company',
    'contacts.companyName': 'Company Name',
    'contacts.position': 'Position',
    'contacts.about': 'About',
    'companies.industry': 'Industry',
  };
  return m[key] ?? key;
};

const company: Company = {
  id: 'acme',
  name: 'Acme Corp',
  industry: 'Technology',
  description: 'A widget maker',
} as Company;

const contact: Contact = { id: 'c1', jobTitle: 'Engineer' } as Contact;

function renderCard(
  overrides: {
    onChangeCompany?: () => void;
    onViewInGraph?: () => void;
  } = {}
): {
  onChangeCompany: ReturnType<typeof vi.fn>;
  onViewInGraph: ReturnType<typeof vi.fn>;
} {
  const onChangeCompany = overrides.onChangeCompany ?? vi.fn();
  const onViewInGraph = overrides.onViewInGraph ?? vi.fn();
  render(
    <MemoryRouter>
      <CompanyDetailsCard
        contact={contact}
        company={company}
        employment={null}
        onChangeCompany={onChangeCompany as () => void}
        onViewInGraph={onViewInGraph as () => void}
        t={mockT}
      />
    </MemoryRouter>
  );
  return {
    onChangeCompany: onChangeCompany as ReturnType<typeof vi.fn>,
    onViewInGraph: onViewInGraph as ReturnType<typeof vi.fn>,
  };
}

describe('CompanyDetailsCard', () => {
  it('renders the company name, industry, and description', () => {
    renderCard();
    expect(screen.getByText('Acme Corp')).toBeTruthy();
    expect(screen.getByText('Technology')).toBeTruthy();
    expect(screen.getByText('A widget maker')).toBeTruthy();
  });

  it('falls back to the contact jobTitle for position when no employment record', () => {
    renderCard();
    expect(screen.getByText('Engineer')).toBeTruthy();
  });

  it('calls onViewInGraph when the View in Graph button is clicked', () => {
    const { onViewInGraph } = renderCard();
    fireEvent.click(screen.getByTestId('view-in-graph-button'));
    expect(onViewInGraph).toHaveBeenCalledTimes(1);
  });

  it('calls onChangeCompany when the Change Company button is clicked', () => {
    const { onChangeCompany } = renderCard();
    fireEvent.click(screen.getByTestId('change-company-button'));
    expect(onChangeCompany).toHaveBeenCalledTimes(1);
  });
});
