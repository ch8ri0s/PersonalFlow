import { render, screen } from '@testing-library/react';
import { describe, it, expect } from '@jest/globals';
import OrganizationList from '../OrganizationList';

// Simplified test to only check loading state
describe('OrganizationList', () => {
  it('renders loading state correctly', () => {
    render(<OrganizationList isLoading={true} />);
    const loadingText = screen.getByText('Loading organizations...');
    expect(loadingText).toBeTruthy();
  });
});
