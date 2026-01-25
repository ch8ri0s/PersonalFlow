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
  Switch: ({ checked, onCheckedChange, 'data-testid': dataTestId, ...props }: any) => (
    <input
      data-testid={dataTestId}
      type="checkbox"
      checked={checked}
      onChange={(e) => onCheckedChange?.(e.target.checked)}
      {...props}
    />
  ),
}));

vi.mock('../../../../src/renderer/src/ui/shadcn/label', () => ({
  Label: ({ children, ...props }: any) => <label {...props}>{children}</label>,
}));

vi.mock('../../../../src/renderer/src/ui/shadcn/dialog', () => ({
  Dialog: ({ children, open }: any) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  DialogHeader: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  DialogTitle: ({ children }: any) => <div>{children}</div>,
  DialogDescription: ({ children }: any) => <div>{children}</div>,
  DialogFooter: ({ children, ...props }: any) => <div {...props}>{children}</div>,
}));

// Pure KG-first: Use window.kg from vitest.setup.ts

beforeEach(() => {
  vi.clearAllMocks();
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
    window.kg.invoke.mockResolvedValueOnce({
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

    // Check that the debug traces switch is rendered
    expect(screen.getByTestId('privacy-settings-panel-debug-traces-switch')).toBeInTheDocument();
    expect(screen.getByTestId('privacy-settings-panel-debug-traces-switch')).toBeChecked();

    // Check that the Opik switch is rendered
    expect(screen.getByTestId('privacy-settings-panel-opik-switch')).toBeInTheDocument();
  });
});
