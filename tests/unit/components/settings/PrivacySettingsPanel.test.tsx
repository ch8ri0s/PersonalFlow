import { vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PrivacySettingsPanel from '../../../../src/renderer/src/components/settings/panels/PrivacySettingsPanel';

// Minimal mocks for UI primitives used in the panel
vi.mock('../../../../src/renderer/src/ui/Card', () => ({
  Card: ({ children }: any) => <div>{children}</div>,
  CardHeader: ({ children }: any) => <div>{children}</div>,
  CardTitle: ({ children }: any) => <div>{children}</div>,
  CardDescription: ({ children }: any) => <div>{children}</div>,
  CardContent: ({ children }: any) => <div>{children}</div>,
}));

vi.mock('../../../../src/renderer/src/ui/Alert', () => ({
  Alert: ({ children }: any) => <div>{children}</div>,
  AlertDescription: ({ children }: any) => <div>{children}</div>,
}));

vi.mock('../../../../src/renderer/src/ui/shadcn/button', () => ({
  Button: ({ children, onClick }: any) => (
    <button onClick={onClick}>{children}</button>
  ),
}));

vi.mock('../../../../src/renderer/src/ui/Badge', () => ({
  Badge: ({ children, ...props }: any) => <div {...props}>{children}</div>,
}));

vi.mock('../../../../src/renderer/src/ui/shadcn/switch', () => ({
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
const mockInvoke = vi.fn();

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
  it('renders privacy settings panel with analytics status', async () => {
    // Mock the analytics status call
    mockInvoke.mockResolvedValueOnce({
      success: true,
      data: {
        consentGiven: false,
        analyticsEnabled: false,
        consentDate: null,
        dataRetentionDays: 7,
        localEventsCount: 0,
        canDeleteData: true,
      },
    });

    render(
      <PrivacySettingsPanel
        settings={{ debugTraces: true }} // Enable debug traces to show PostHog/Opik text
        onSettingsChange={() => {}}
        onDeleteAllData={async () => {}}
      />
    );

    // Wait for component to render
    await waitFor(() => {
      expect(screen.getByText('Data Privacy')).toBeInTheDocument();
    });

    // Check that the analytics toggle is rendered
    expect(screen.getByLabelText('analytics-toggle')).toBeInTheDocument();

    // Check that privacy-related text is present (only visible when debugTraces is true)
    expect(screen.getByText(/PostHog Analytics/i)).toBeInTheDocument();
    expect(screen.getByText(/Opik tracing/i)).toBeInTheDocument();
  });
});
