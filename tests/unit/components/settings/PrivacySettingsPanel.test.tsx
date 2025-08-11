import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PrivacySettingsPanel from '../../../../src/renderer/src/components/settings/panels/PrivacySettingsPanel';

// Minimal mocks for UI primitives used in the panel
jest.mock('../../../../src/renderer/src/components/ui/card', () => ({
  Card: ({ children }: any) => <div>{children}</div>,
  CardHeader: ({ children }: any) => <div>{children}</div>,
  CardTitle: ({ children }: any) => <div>{children}</div>,
  CardDescription: ({ children }: any) => <div>{children}</div>,
  CardContent: ({ children }: any) => <div>{children}</div>,
}));

jest.mock('../../../../src/renderer/src/components/ui/alert', () => ({
  Alert: ({ children }: any) => <div>{children}</div>,
  AlertDescription: ({ children }: any) => <div>{children}</div>,
}));

jest.mock('../../../../src/renderer/src/components/ui/button', () => ({
  Button: ({ children, onClick }: any) => (
    <button onClick={onClick}>{children}</button>
  ),
}));

jest.mock('../../../../src/renderer/src/components/ui/badge', () => ({
  Badge: ({ children, ...props }: any) => <div {...props}>{children}</div>,
}));

jest.mock('../../../../src/renderer/src/components/ui/switch', () => ({
  Switch: ({ checked, onCheckedChange }: any) => (
    <input
      aria-label="analytics-toggle"
      type="checkbox"
      checked={checked}
      onChange={(e) => onCheckedChange?.(e.target.checked)}
    />
  ),
}));

// Mock window.api IPC calls
const mockInvoke = jest.fn();

beforeEach(() => {
  (window as any).api = { invoke: mockInvoke };
  mockInvoke.mockReset();
});

const baseStatus = {
  config: {
    allowAnalyticsTracking: false,
    allowOpikTracing: false,
    allowLocalMetrics: true,
    dataRetentionDays: 7,
  },
  dataStored: {
    localMetrics: 0,
    localAlerts: 0,
    dailyCostEntries: 0,
    oldestMetricDate: null,
    newestMetricDate: null,
  },
  externalServices: {
    opikEnabled: false,
    analyticsEnabled: false,
  },
};

describe('PrivacySettingsPanel', () => {
  it('shows correct Enabled/Disabled badges from externalServices', async () => {
    // Mock initial load of monitoring status
    mockInvoke.mockResolvedValueOnce({ success: true, data: baseStatus });

    render(
      <PrivacySettingsPanel
        settings={{ debugTraces: false }}
        onSettingsChange={() => {}}
        onDeleteAllData={async () => {}}
      />
    );

    // Wait initial load
    await waitFor(() => {
      expect(screen.getByTestId('posthog-status')).toBeInTheDocument();
    });

    expect(screen.getByTestId('posthog-status').textContent).toBe('Disabled');
    expect(screen.getByTestId('opik-status').textContent).toBe('Disabled');

    // Mock the reload settings call (which returns nothing)
    mockInvoke.mockResolvedValueOnce(undefined);

    // Mock the second getPrivacyStatus call with updated status
    mockInvoke.mockResolvedValueOnce({
      success: true,
      data: {
        ...baseStatus,
        externalServices: { analyticsEnabled: true, opikEnabled: true },
      },
    });

    // Trigger reload via toggle
    fireEvent.click(screen.getByLabelText('analytics-toggle'));

    await waitFor(() => {
      expect(screen.getByTestId('posthog-status').textContent).toBe('Enabled');
    });
    expect(screen.getByTestId('opik-status').textContent).toBe('Enabled');
  });
});
