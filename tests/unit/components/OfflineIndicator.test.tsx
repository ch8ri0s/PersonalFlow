/**
 * OfflineIndicator Component Tests
 * Story 6-8: Offline Operation
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

let mockIsOnline: boolean;
let mockIsLoading: boolean;

vi.mock('../../../src/renderer/src/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({
    isOnline: mockIsOnline,
    isLoading: mockIsLoading,
  }),
}));

vi.mock('../../../src/renderer/src/hooks/app/useTranslation', () => ({
  useTranslation: () => ({
    tOffline: (key: string) => key,
  }),
}));

vi.mock('lucide-react', () => ({
  WifiOff: (props: any) => <span data-testid="wifi-off-icon" {...props} />,
}));

import { OfflineIndicator } from '../../../src/renderer/src/components/OfflineIndicator';

describe('OfflineIndicator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsOnline = true;
    mockIsLoading = false;
  });

  it('should render nothing when online', () => {
    const { container } = render(<OfflineIndicator />);
    expect(container.innerHTML).toBe('');
  });

  it('should render nothing when loading', () => {
    mockIsLoading = true;
    mockIsOnline = false;
    const { container } = render(<OfflineIndicator />);
    expect(container.innerHTML).toBe('');
  });

  it('should render offline badge when offline', () => {
    mockIsOnline = false;
    render(<OfflineIndicator />);

    const indicator = screen.getByTestId('offline-indicator');
    expect(indicator).toBeInTheDocument();
    expect(indicator).toHaveAttribute('role', 'status');
    expect(indicator).toHaveAttribute('aria-live', 'polite');
  });

  it('should show WifiOff icon when offline', () => {
    mockIsOnline = false;
    render(<OfflineIndicator />);

    expect(screen.getByTestId('wifi-off-icon')).toBeInTheDocument();
  });

  it('should show translated indicator text when offline', () => {
    mockIsOnline = false;
    render(<OfflineIndicator />);

    expect(screen.getByText('indicator')).toBeInTheDocument();
    expect(screen.getByText('indicator')).not.toHaveClass('sr-only');
  });

  it('compact: shows the icon only, keeping the text for assistive tech', () => {
    mockIsOnline = false;
    render(<OfflineIndicator compact />);

    expect(screen.getByTestId('wifi-off-icon')).toBeInTheDocument();
    expect(screen.getByText('indicator')).toHaveClass('sr-only');
    expect(screen.getByTestId('offline-indicator')).toHaveAttribute(
      'role',
      'status'
    );
  });

  it('compact: renders nothing when online', () => {
    const { container } = render(<OfflineIndicator compact />);
    expect(container.innerHTML).toBe('');
  });
});
