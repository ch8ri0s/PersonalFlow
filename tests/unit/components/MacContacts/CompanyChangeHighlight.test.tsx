// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CompanyChangeHighlight } from '../../../../src/renderer/src/components/MacContacts/CompanyChangeHighlight';

describe('CompanyChangeHighlight', () => {
  it('should render old and new company names', () => {
    render(
      <CompanyChangeHighlight oldCompany="Old Corp" newCompany="New Corp" />
    );

    expect(screen.getByText('Old Corp')).toBeTruthy();
    expect(screen.getByText('New Corp')).toBeTruthy();
  });

  it('should show dash for empty company name', () => {
    render(<CompanyChangeHighlight oldCompany="" newCompany="New Corp" />);

    const dashes = screen.getAllByText('—');
    expect(dashes.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('New Corp')).toBeTruthy();
  });

  it('should have correct test id', () => {
    render(<CompanyChangeHighlight oldCompany="Old" newCompany="New" />);

    expect(screen.getByTestId('company-change-highlight')).toBeTruthy();
  });

  it('should show transition label', () => {
    render(<CompanyChangeHighlight oldCompany="Old" newCompany="New" />);

    expect(screen.getByText(/Company transition/i)).toBeTruthy();
  });
});
