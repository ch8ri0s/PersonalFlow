import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import OrganizationDetail from '../OrganizationDetail';
import { Organization, Contact } from '../../types';

describe('OrganizationDetail', () => {
  const mockOrganization: Organization = {
    id: '1',
    name: 'Test Organization',
    email: 'contact@test.com',
    phone: '123-456-7890',
    website: 'https://test.com',
    linkedin_url: 'https://linkedin.com/company/test',
    twitter_url: 'https://twitter.com/test',
    notes: 'A test organization',
    created_at: Date.now(),
    updated_at: Date.now(),
  };

  const mockContacts: Contact[] = [
    {
      id: '1',
      user_id: 'test-user',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@test.com',
      created_at: Date.now(),
      updated_at: Date.now(),
      tags: [],
    },
  ];

  const mockHandlers = {
    onEdit: jest.fn(),
    onDelete: jest.fn(),
    onEnrichFromLinkedIn: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  const renderComponent = (props: any = {}) => {
    return render(
      <MemoryRouter>
        <OrganizationDetail
          organization={mockOrganization}
          contacts={mockContacts}
          {...mockHandlers}
          {...props}
        />
      </MemoryRouter>
    );
  };

  it('renders loading state correctly', () => {
    render(
      <MemoryRouter>
        <OrganizationDetail isLoading={true} />
      </MemoryRouter>
    );
    expect(
      screen.getByText('Loading organization details...')
    ).toBeInTheDocument();
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('renders empty state correctly', () => {
    render(
      <MemoryRouter>
        <OrganizationDetail organization={undefined} />
      </MemoryRouter>
    );
    expect(
      screen.getByText('Select an organization to view details')
    ).toBeInTheDocument();
  });

  it('renders organization details correctly', () => {
    renderComponent();

    expect(screen.getByText('Test Organization')).toBeInTheDocument();
    expect(screen.getByText('contact@test.com')).toBeInTheDocument();
    expect(screen.getByText('123-456-7890')).toBeInTheDocument();
    expect(screen.getByText('A test organization')).toBeInTheDocument();

    const websiteLink = screen.getByText('https://test.com');
    expect(websiteLink).toHaveAttribute('href', 'https://test.com');
    expect(websiteLink).toHaveAttribute('target', '_blank');

    const linkedinLink = screen.getByText('https://linkedin.com/company/test');
    expect(linkedinLink).toHaveAttribute(
      'href',
      'https://linkedin.com/company/test'
    );
  });

  it('switches between details and contacts tabs', async () => {
    renderComponent();

    // Initially on details tab
    expect(screen.getByText('contact@test.com')).toBeInTheDocument();

    // Switch to contacts tab
    const contactsTab = screen.getByRole('button', { name: /Contacts \(1\)/ });
    fireEvent.click(contactsTab);

    await waitFor(() => {
      expect(screen.getByText('Associated Contacts')).toBeInTheDocument();
      expect(screen.getByText('John Doe')).toBeInTheDocument();
    });

    // Switch back to details tab
    const detailsTab = screen.getByRole('button', { name: 'Details' });
    fireEvent.click(detailsTab);
    expect(screen.getByText('contact@test.com')).toBeInTheDocument();
  });

  it('handles action buttons correctly', () => {
    renderComponent();

    const editButton = screen.getByTitle('Edit organization');
    fireEvent.click(editButton);
    expect(mockHandlers.onEdit).toHaveBeenCalledWith(mockOrganization.id);

    const enrichButton = screen.getByTitle('Enrich with LinkedIn data');
    fireEvent.click(enrichButton);
    expect(mockHandlers.onEnrichFromLinkedIn).toHaveBeenCalledWith(
      mockOrganization.id
    );

    const deleteButton = screen.getByTitle('Delete organization');
    fireEvent.click(deleteButton);
    expect(mockHandlers.onDelete).toHaveBeenCalledWith(mockOrganization.id);
  });

  it('shows enriching state correctly', () => {
    renderComponent({ isEnriching: true });

    const enrichButton = screen.getByRole('button', { name: 'Enriching...' });
    expect(enrichButton).toBeInTheDocument();
    expect(enrichButton).toBeDisabled();
  });

  it('renders empty contacts message when no contacts are available', async () => {
    renderComponent({ contacts: [] });

    const contactsTab = screen.getByRole('button', { name: /Contacts \(0\)/ });
    fireEvent.click(contactsTab);

    await waitFor(() => {
      expect(
        screen.getByText('No contacts associated with this organization')
      ).toBeInTheDocument();
    });
  });
});
