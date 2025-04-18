import React from 'react';
import { render, screen } from '@testing-library/react';
import OrganizationListNoCss from '../OrganizationList.nocss';

describe('OrganizationListNoCss', () => {
  test('renders loading state', () => {
    render(<OrganizationListNoCss isLoading={true} />);
    const loadingText = screen.getByText('Loading organizations...');
    expect(loadingText).toBeTruthy();
  });
}); 