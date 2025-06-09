import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { describe, it, expect, beforeEach } from '@jest/globals';
import OrganizationForm from '../OrganizationForm';
import { Organization } from '../../types';

describe('OrganizationForm', () => {
  const mockOrganization: Partial<Organization> = {
    id: 'test-org-id',
    name: 'Test Organization',
    industry: 'Technology',
    website: 'https://test.com',
    linkedinUrl: 'https://linkedin.com/company/test',
    description: 'A test organization',
    size: '11-50',
    location: 'San Francisco',
    tags: ['tech', 'startup'],
    created_at: Date.now(),
    updated_at: Date.now(),
  };

  const mockHandlers = {
    onSubmit: jest.fn(),
    onCancel: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders empty form correctly', () => {
    render(<OrganizationForm {...mockHandlers} />);

    expect(screen.getByText('New Organization')).toBeInTheDocument();
    expect(screen.getByLabelText(/Organization Name/i)).toHaveValue('');
    expect(screen.getByLabelText(/Industry/i)).toHaveValue('');
    expect(screen.getByLabelText(/Website/i)).toHaveValue('');
    expect(screen.getByLabelText(/LinkedIn Company Page/i)).toHaveValue('');
    expect(screen.getByLabelText(/Description/i)).toHaveValue('');
    expect(screen.getByLabelText(/Location/i)).toHaveValue('');
  });

  it('renders form with initial data correctly', () => {
    render(
      <OrganizationForm initialData={mockOrganization} {...mockHandlers} />
    );

    expect(screen.getByText('Edit Organization')).toBeInTheDocument();
    expect(screen.getByLabelText(/Organization Name/i)).toHaveValue(
      mockOrganization.name
    );
    expect(screen.getByLabelText(/Industry/i)).toHaveValue(
      mockOrganization.industry
    );
    expect(screen.getByLabelText(/Website/i)).toHaveValue(
      mockOrganization.website
    );
    expect(screen.getByLabelText(/LinkedIn Company Page/i)).toHaveValue(
      mockOrganization.linkedinUrl
    );
    expect(screen.getByLabelText(/Description/i)).toHaveValue(
      mockOrganization.description
    );
    expect(screen.getByLabelText(/Location/i)).toHaveValue(
      mockOrganization.location
    );

    // Check tags
    mockOrganization.tags.forEach((tag) => {
      expect(screen.getByText(tag)).toBeInTheDocument();
    });
  });

  it('validates required fields', async () => {
    render(<OrganizationForm {...mockHandlers} />);

    // Try to submit empty form
    fireEvent.click(screen.getByText(/Create Organization/i));

    // Touch the name field to trigger validation
    const nameInput = screen.getByLabelText(/Organization Name/i);
    fireEvent.blur(nameInput);

    await waitFor(() => {
      expect(
        screen.getByText('Organization name is required')
      ).toBeInTheDocument();
    });
  });

  it('validates website URL format', async () => {
    render(<OrganizationForm {...mockHandlers} />);

    const websiteInput = screen.getByLabelText(/Website/i);
    fireEvent.change(websiteInput, { target: { value: 'invalid-url' } });
    fireEvent.blur(websiteInput);

    expect(
      screen.getByText('Please enter a valid website URL')
    ).toBeInTheDocument();
  });

  it('validates LinkedIn URL format', async () => {
    render(<OrganizationForm {...mockHandlers} />);

    const linkedinInput = screen.getByLabelText(/LinkedIn Company Page/i);
    fireEvent.change(linkedinInput, {
      target: { value: 'invalid-linkedin-url' },
    });
    fireEvent.blur(linkedinInput);

    expect(
      screen.getByText('Please enter a valid LinkedIn company URL')
    ).toBeInTheDocument();
  });

  it('handles tag management correctly', async () => {
    render(<OrganizationForm {...mockHandlers} />);

    const tagInput = screen.getByPlaceholderText(/Add tags/i);

    // Add tag with Enter key
    fireEvent.change(tagInput, { target: { value: 'newtag' } });
    fireEvent.keyDown(tagInput, { key: 'Enter' });
    expect(screen.getByText('newtag')).toBeInTheDocument();
    expect(tagInput).toHaveValue('');

    // Add tag with comma
    fireEvent.change(tagInput, { target: { value: 'another' } });
    fireEvent.keyDown(tagInput, { key: ',' });
    expect(screen.getByText('another')).toBeInTheDocument();

    // Remove tag - find all buttons and filter for remove-tag class
    const allButtons = screen.getAllByRole('button');
    const removeButtons = allButtons.filter(button => 
      button.className && button.className.includes('remove-tag')
    );
    expect(removeButtons).toHaveLength(2);
    fireEvent.click(removeButtons[0]); // Click first remove button
    expect(screen.queryByText('newtag')).not.toBeInTheDocument();
  });

  it('prevents duplicate tags', async () => {
    render(<OrganizationForm {...mockHandlers} />);

    const tagInput = screen.getByPlaceholderText(/Add tags/i);

    // Add tag
    fireEvent.change(tagInput, { target: { value: 'duplicate' } });
    fireEvent.keyDown(tagInput, { key: 'Enter' });

    // Try to add same tag again
    fireEvent.change(tagInput, { target: { value: 'duplicate' } });
    fireEvent.keyDown(tagInput, { key: 'Enter' });

    // Should only appear once
    expect(screen.getAllByText('duplicate')).toHaveLength(1);
  });

  it('submits form data correctly', async () => {
    render(<OrganizationForm {...mockHandlers} />);

    // Fill out form
    fireEvent.change(screen.getByLabelText(/Organization Name/i), {
      target: { value: 'New Org' },
    });
    fireEvent.change(screen.getByLabelText(/Industry/i), {
      target: { value: 'Tech' },
    });
    fireEvent.change(screen.getByLabelText(/Website/i), {
      target: { value: 'https://neworg.com' },
    });

    // Add a tag
    const tagInput = screen.getByPlaceholderText(/Add tags/i);
    fireEvent.change(tagInput, { target: { value: 'newtag' } });
    fireEvent.keyDown(tagInput, { key: 'Enter' });

    // Submit form
    fireEvent.click(screen.getByText('Create Organization'));

    expect(mockHandlers.onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'New Org',
        industry: 'Tech',
        website: 'https://neworg.com',
        tags: ['newtag'],
      })
    );
  });

  it('handles loading state correctly', () => {
    render(<OrganizationForm isLoading={true} {...mockHandlers} />);

    expect(screen.getByText('Saving...')).toBeInTheDocument();
    expect(screen.getByText('Saving...')).toBeDisabled();
    expect(screen.getByLabelText(/Organization Name/i)).toBeDisabled();
    expect(screen.getByText('Cancel')).toBeDisabled();
  });

  it('calls onCancel when cancel button is clicked', () => {
    render(<OrganizationForm {...mockHandlers} />);

    fireEvent.click(screen.getByText('Cancel'));
    expect(mockHandlers.onCancel).toHaveBeenCalled();
  });
});
