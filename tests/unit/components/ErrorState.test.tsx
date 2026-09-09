/**
 * ErrorState — prefixable data-testid via `tid()`, retry/back, details.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ErrorState } from '../../../src/renderer/src/components/ErrorState';

describe('ErrorState', () => {
  it('uses default test ids when data-testid is omitted', () => {
    render(<ErrorState />);

    expect(screen.getByTestId('error-state')).toBeInTheDocument();
    expect(screen.getByTestId('error-state-title')).toHaveTextContent(
      'Something went wrong'
    );
    expect(screen.getByTestId('error-state-message')).toHaveTextContent(
      'An error occurred while loading data'
    );
  });

  it('prefixes test ids when data-testid is provided', () => {
    render(<ErrorState data-testid="contact-load" title="Load failed" />);

    expect(screen.getByTestId('contact-load')).toBeInTheDocument();
    expect(screen.getByTestId('contact-load-title')).toHaveTextContent(
      'Load failed'
    );
    expect(screen.getByTestId('contact-load-content')).toBeInTheDocument();
    expect(screen.queryByTestId('error-state-title')).not.toBeInTheDocument();
  });

  it('shows a string error message without details', () => {
    render(<ErrorState error="timeout" showDetails data-testid="err" />);

    expect(screen.getByTestId('err-error-message')).toHaveTextContent(
      'timeout'
    );
    expect(screen.queryByTestId('err-details')).not.toBeInTheDocument();
  });

  it('shows Error.message and stack when showDetails is true', () => {
    const error = new Error('boom');
    error.stack = 'Error: boom\n    at test';
    render(<ErrorState error={error} showDetails data-testid="err" />);

    expect(screen.getByTestId('err-error-message')).toHaveTextContent('boom');
    expect(screen.getByTestId('err-details-stack')).toHaveTextContent(
      'Error: boom'
    );
  });

  it('calls onRetry and onBack', () => {
    const onRetry = vi.fn();
    const onBack = vi.fn();
    render(<ErrorState onRetry={onRetry} onBack={onBack} data-testid="err" />);

    fireEvent.click(screen.getByTestId('err-retry-button'));
    fireEvent.click(screen.getByTestId('err-back-button'));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
