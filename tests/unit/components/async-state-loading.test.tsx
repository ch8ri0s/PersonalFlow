/**
 * Loading-state tests for the shared LoadingSpinner. (The CompanyList cases
 * went with the stranded company panel tree, DW-151.)
 */

import { describe, it, expect } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { LoadingSpinner } from '../../../src/renderer/src/components/LoadingSpinner';
import { setupI18n } from '../../setup/i18n-setup';

// Setup i18n for tests
setupI18n();

describe('LoadingSpinner Component', () => {
  it('should render loading spinner with default testid', () => {
    render(<LoadingSpinner />);

    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('should render loading spinner with custom testid', () => {
    render(<LoadingSpinner data-testid="custom-loading" />);

    expect(screen.getByTestId('custom-loading')).toBeInTheDocument();
  });

  it('should have proper role for accessibility', () => {
    render(<LoadingSpinner />);

    const spinner = screen.getByTestId('loading-spinner');
    expect(spinner).toHaveAttribute('role', 'status');
  });

  it('should have proper centering classes', () => {
    render(<LoadingSpinner />);

    // The centered wrapper contains the spinner
    const wrapper = screen.getByTestId('loading-spinner').parentElement!;
    expect(wrapper).toHaveClass('flex');
    expect(wrapper).toHaveClass('justify-center');
    expect(wrapper).toHaveClass('items-center');
  });
});
