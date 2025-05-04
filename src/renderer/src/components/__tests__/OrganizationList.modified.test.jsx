import { render, screen } from '@testing-library/react';
import OrganizationList from '../OrganizationList';

// Simplified test that avoids jest-dom and minimizes test complexity
describe('OrganizationList Simplified', () => {
  test('renders loading state', () => {
    render(<OrganizationList isLoading={true} />);
    expect(screen.getByText('Loading organizations...')).toBeTruthy();
  });
});
