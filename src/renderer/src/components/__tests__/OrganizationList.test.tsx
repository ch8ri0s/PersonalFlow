import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from '@jest/globals';
import OrganizationList from '../OrganizationList';

// Simplified test to only check loading state
describe('OrganizationList', () => {
  it('renders loading state correctly', () => {
    // Provide all required props to prevent infinite loop
    const mockProps = {
      organizations: [],
      onSelect: jest.fn(),
      onEdit: jest.fn(),
      onDelete: jest.fn(),
      isLoading: true
    };

    render(<OrganizationList {...mockProps} />);
    const loadingText = screen.getByText('Loading organizations...');
    expect(loadingText).toBeTruthy();
  });
});
