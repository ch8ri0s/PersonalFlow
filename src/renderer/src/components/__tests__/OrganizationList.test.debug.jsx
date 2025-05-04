import { render, screen } from '@testing-library/react';
import { describe, it, expect } from '@jest/globals';
// Removed jest-dom import
import OrganizationList from '../OrganizationList';

describe('OrganizationList', () => {
  it('renders loading state correctly', () => {
    render(<OrganizationList isLoading={true} />);
    const loadingText = screen.getByText('Loading organizations...');
    expect(loadingText).toBeTruthy();
  });
});
