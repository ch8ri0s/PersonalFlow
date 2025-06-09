import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach } from '@jest/globals';
import '@testing-library/jest-dom';
import OrganizationDetail from '../OrganizationDetail';
import { Organization, Contact } from '../../types';

describe('OrganizationDetail', () => {
  const mockOrganization: Organization = {
    id: '1',
    name: 'Test Organization',
    industry: 'Technology',
    size: '11-50',
    location: 'San Francisco',
    description: 'A test organization',
    website: 'https://test.com',
    linkedinUrl: 'https://linkedin.com/company/test',
    tags: ['tech', 'startup'],
    created_at: Date.now(),
    updated_at: Date.now(),
  };

  const mockContacts: Contact[] = [
    {
      id: '1',
      user_id: 'test-user',
      first_name: 'John',
      last_name: 'Doe',
      job_title: 'CEO',
      email: 'john@test.com',
      phone: '123-456-7890',
      tags: [],
      created_at: Date.now(),
      updated_at: Date.now(),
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

  it('renders loading state correctly', () => {
    render(<OrganizationDetail isLoading={true} />);
    expect(
      screen.getByText('Loading organization details...')
    ).toBeInTheDocument();
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('renders empty state correctly', () => {
    render(<OrganizationDetail organization={undefined} />);
    expect(
      screen.getByText('Select an organization to view details')
    ).toBeInTheDocument();
  });

  it('renders organization details correctly', async () => {
    render(
      <OrganizationDetail
        organization={mockOrganization}
        contacts={mockContacts}
        {...mockHandlers}
      />
    );

    // Check basic information
    expect(screen.getByText('Test Organization')).toBeInTheDocument();
    expect(screen.getByText('Technology')).toBeInTheDocument();
    expect(screen.getByText('11-50')).toBeInTheDocument();
    expect(screen.getByText('San Francisco')).toBeInTheDocument();
    expect(screen.getByText('A test organization')).toBeInTheDocument();

    // Check links
    const websiteLink = screen.getByText('https://test.com');
    expect(websiteLink).toHaveAttribute('href', 'https://test.com');
    expect(websiteLink).toHaveAttribute('target', '_blank');
    expect(websiteLink).toHaveAttribute('rel', 'noopener noreferrer');

    const linkedinLink = screen.getByText('Company Page');
    expect(linkedinLink).toHaveAttribute(
      'href',
      'https://linkedin.com/company/test'
    );
    expect(linkedinLink).toHaveAttribute('target', '_blank');
    expect(linkedinLink).toHaveAttribute('rel', 'noopener noreferrer');

    // Check tags
    expect(screen.getByText('tech')).toBeInTheDocument();
    expect(screen.getByText('startup')).toBeInTheDocument();
  });

  it('switches between details and contacts tabs', async () => {
    render(
      <OrganizationDetail
        organization={mockOrganization}
        contacts={mockContacts}
        {...mockHandlers}
      />
    );

    // Initially on details tab
    expect(screen.getByText('Basic Information')).toBeInTheDocument();

    // Switch to contacts tab
    const contactsTab = screen.getByRole('button', { name: /Contacts \(1\)/ });
    fireEvent.click(contactsTab);

    await waitFor(() => {
      expect(screen.getByText('Associated Contacts')).toBeInTheDocument();
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('CEO')).toBeInTheDocument();
    });

    // Check contact links
    const emailLink = screen.getByText('john@test.com');
    expect(emailLink).toHaveAttribute('href', 'mailto:john@test.com');

    const phoneLink = screen.getByText('123-456-7890');
    expect(phoneLink).toHaveAttribute('href', 'tel:123-456-7890');

    // Switch back to details tab
    const detailsTab = screen.getByRole('button', { name: /Details/ });
    fireEvent.click(detailsTab);
    expect(screen.getByText('Basic Information')).toBeInTheDocument();
  });

  it('handles action buttons correctly', async () => {
    render(
      <OrganizationDetail
        organization={mockOrganization}
        contacts={mockContacts}
        {...mockHandlers}
      />
    );

    // Test edit button
    const editButton = screen.getByRole('button', { name: /Edit/ });
    fireEvent.click(editButton);
    expect(mockHandlers.onEdit).toHaveBeenCalledWith(mockOrganization.id);

    // Test enrich button
    const enrichButton = screen.getByRole('button', {
      name: /Enrich from LinkedIn/,
    });
    fireEvent.click(enrichButton);
    expect(mockHandlers.onEnrichFromLinkedIn).toHaveBeenCalledWith(
      mockOrganization.id
    );

    // Test delete button with confirmation
    window.confirm = jest.fn(() => true);
    const deleteButton = screen.getByRole('button', { name: /Delete/ });
    fireEvent.click(deleteButton);
    expect(window.confirm).toHaveBeenCalledWith(
      'Are you sure you want to delete this organization?'
    );
    expect(mockHandlers.onDelete).toHaveBeenCalledWith(mockOrganization.id);
  });

  it('disables enrich button when LinkedIn URL is not available', () => {
    const orgWithoutLinkedIn = { ...mockOrganization, linkedinUrl: '' };
    render(
      <OrganizationDetail
        organization={orgWithoutLinkedIn}
        contacts={mockContacts}
        {...mockHandlers}
      />
    );

    const enrichButton = screen.getByRole('button', {
      name: /Enrich from LinkedIn/,
    });
    expect(enrichButton).toBeDisabled();
  });

  it('shows enriching state correctly', () => {
    render(
      <OrganizationDetail
        organization={mockOrganization}
        contacts={mockContacts}
        isEnriching={true}
        {...mockHandlers}
      />
    );

    const enrichButton = screen.getByRole('button', { name: 'Enriching...' });
    expect(enrichButton).toBeInTheDocument();
    expect(enrichButton).toBeDisabled();
  });

  it('renders empty contacts message when no contacts are available', async () => {
    render(
      <OrganizationDetail
        organization={mockOrganization}
        contacts={[]}
        {...mockHandlers}
      />
    );

    const contactsTab = screen.getByRole('button', { name: /Contacts \(0\)/ });
    fireEvent.click(contactsTab);

    await waitFor(() => {
      expect(
        screen.getByText('No contacts associated with this organization')
      ).toBeInTheDocument();
    });
  });
});
