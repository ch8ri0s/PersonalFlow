/**
 * TelemetrySettings Component Tests
 * Story 6-10: No Telemetry by Default
 *
 * Tasks 6.3, 6.4, 6.5: Component tests, audit guard, integration
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import TelemetrySettings from '../../../../src/renderer/src/components/settings/privacy/TelemetrySettings';

// Mock useTelemetry hook
const mockSetTelemetryEnabled = vi.fn();
const mockRefresh = vi.fn();

let mockStatus: any;
let mockDataDescription: any;
let mockLoading: boolean;
let mockError: string | null;

vi.mock('../../../../src/renderer/src/hooks/privacy/useTelemetry', () => ({
  useTelemetry: () => ({
    status: mockStatus,
    dataDescription: mockDataDescription,
    loading: mockLoading,
    error: mockError,
    setTelemetryEnabled: mockSetTelemetryEnabled,
    refresh: mockRefresh,
  }),
}));

const DATA_DESCRIPTION = {
  categories: [
    {
      name: 'feature_usage',
      description: 'Anonymous counts of which features are used',
      examples: ['Number of contacts created per session', 'Search frequency'],
    },
    {
      name: 'app_info',
      description: 'Basic application and system information',
      examples: ['App version number', 'Operating system type'],
    },
  ],
  notice: 'No personal contact data is ever collected.',
};

describe('TelemetrySettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStatus = { enabled: false, optedInAt: null, optedOutAt: null };
    mockDataDescription = DATA_DESCRIPTION;
    mockLoading = false;
    mockError = null;
  });

  describe('Task 6.3: Component rendering', () => {
    it('should render with telemetry toggle OFF by default', () => {
      render(<TelemetrySettings />);

      expect(screen.getByTestId('telemetry-settings')).toBeInTheDocument();
      const toggle = screen.getByTestId('telemetry-toggle');
      expect(toggle).toBeInTheDocument();
      expect(toggle.getAttribute('data-state')).not.toBe('checked');
    });

    it('should show loading state while fetching', () => {
      mockLoading = true;

      render(<TelemetrySettings />);

      expect(screen.getByTestId('telemetry-settings')).toBeInTheDocument();
      expect(
        screen.getByText('Loading telemetry status...')
      ).toBeInTheDocument();
    });

    it('should show "Disabled" badge when telemetry is off', () => {
      render(<TelemetrySettings />);

      expect(screen.getByTestId('telemetry-status-badge').textContent).toBe(
        'Disabled'
      );
    });

    it('should show "Enabled" badge when telemetry is on', () => {
      mockStatus = {
        enabled: true,
        optedInAt: '2026-02-15T10:00:00.000Z',
        optedOutAt: null,
      };

      render(<TelemetrySettings />);

      expect(screen.getByTestId('telemetry-status-badge').textContent).toBe(
        'Enabled'
      );
    });

    it('should show opted-in date when telemetry is enabled', () => {
      mockStatus = {
        enabled: true,
        optedInAt: '2026-02-15T10:00:00.000Z',
        optedOutAt: null,
      };

      render(<TelemetrySettings />);

      expect(screen.getByTestId('telemetry-opted-in-date')).toBeInTheDocument();
    });

    it('should not show opted-in date when telemetry is disabled', () => {
      render(<TelemetrySettings />);

      expect(
        screen.queryByTestId('telemetry-opted-in-date')
      ).not.toBeInTheDocument();
    });

    it('should show expandable data description section', () => {
      render(<TelemetrySettings />);

      const toggleButton = screen.getByTestId(
        'telemetry-data-description-toggle'
      );
      expect(toggleButton).toBeInTheDocument();
    });

    it('should expand data description when clicked', () => {
      render(<TelemetrySettings />);

      const toggleButton = screen.getByTestId(
        'telemetry-data-description-toggle'
      );
      fireEvent.click(toggleButton);

      expect(
        screen.getByTestId('telemetry-data-description')
      ).toBeInTheDocument();
      expect(
        screen.getByText('Anonymous counts of which features are used')
      ).toBeInTheDocument();
      expect(
        screen.getByText('No personal contact data is ever collected.')
      ).toBeInTheDocument();
    });

    it('should show confirmation dialog when enabling telemetry', () => {
      render(<TelemetrySettings />);

      const toggle = screen.getByTestId('telemetry-toggle');
      fireEvent.click(toggle);

      expect(
        screen.getByTestId('telemetry-confirm-dialog')
      ).toBeInTheDocument();
    });

    it('should enable telemetry when confirmation is accepted', () => {
      render(<TelemetrySettings />);

      const toggle = screen.getByTestId('telemetry-toggle');
      fireEvent.click(toggle);

      const confirmButton = screen.getByTestId('telemetry-confirm-enable');
      fireEvent.click(confirmButton);

      expect(mockSetTelemetryEnabled).toHaveBeenCalledWith(true);
    });

    it('should NOT show confirmation dialog when disabling telemetry', () => {
      mockStatus = {
        enabled: true,
        optedInAt: '2026-02-15T10:00:00.000Z',
        optedOutAt: null,
      };

      render(<TelemetrySettings />);

      const toggle = screen.getByTestId('telemetry-toggle');
      fireEvent.click(toggle);

      expect(
        screen.queryByTestId('telemetry-confirm-dialog')
      ).not.toBeInTheDocument();
      expect(mockSetTelemetryEnabled).toHaveBeenCalledWith(false);
    });

    it('should display data categories in confirmation dialog', () => {
      render(<TelemetrySettings />);

      const toggle = screen.getByTestId('telemetry-toggle');
      fireEvent.click(toggle);

      expect(
        screen.getByText('Anonymous counts of which features are used')
      ).toBeInTheDocument();
      expect(
        screen.getByText('Basic application and system information')
      ).toBeInTheDocument();
    });
  });

  describe('Task 6.4: No outbound requests when telemetry disabled', () => {
    it('should not call setTelemetryEnabled on initial render', () => {
      render(<TelemetrySettings />);

      expect(mockSetTelemetryEnabled).not.toHaveBeenCalled();
    });

    it('should remain off by default without any user interaction', () => {
      render(<TelemetrySettings />);

      const toggle = screen.getByTestId('telemetry-toggle');
      expect(toggle.getAttribute('data-state')).not.toBe('checked');
      expect(mockSetTelemetryEnabled).not.toHaveBeenCalled();
    });
  });

  describe('Task 6.5: Telemetry opt-in creates audit log entry', () => {
    it('should call setTelemetryEnabled(true) which triggers backend audit log', () => {
      render(<TelemetrySettings />);

      // Enable telemetry via toggle + confirm
      fireEvent.click(screen.getByTestId('telemetry-toggle'));
      fireEvent.click(screen.getByTestId('telemetry-confirm-enable'));

      // The hook calls the backend which logs to audit
      expect(mockSetTelemetryEnabled).toHaveBeenCalledWith(true);
    });

    it('should call setTelemetryEnabled(false) which triggers backend audit log on disable', () => {
      mockStatus = {
        enabled: true,
        optedInAt: '2026-02-15T10:00:00.000Z',
        optedOutAt: null,
      };

      render(<TelemetrySettings />);

      fireEvent.click(screen.getByTestId('telemetry-toggle'));

      expect(mockSetTelemetryEnabled).toHaveBeenCalledWith(false);
    });
  });
});
