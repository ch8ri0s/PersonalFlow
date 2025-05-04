import { render, screen } from '@testing-library/react';
import { describe, it, expect } from '@jest/globals';
import '@testing-library/jest-dom';
import OrganizationList from '../OrganizationList';

describe('OrganizationList', () => {
  // Simplified test with just one test case
  it('renders loading state correctly', () => {
    render(<OrganizationList isLoading={true} />);
    expect(screen.getByText('Loading organizations...')).toBeInTheDocument();
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });
}); 