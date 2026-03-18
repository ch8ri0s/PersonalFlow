// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
/**
 * TelemetrySettings Component Tests
 * Story 28.4: Privacy Settings Provider Status Indicator
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

// Mock useTelemetry hook
const mockSetTelemetryEnabled = vi.fn();
const mockStatus = {
  enabled: false,
  optedInAt: null,
  optedOutAt: null,
  providerConfigured: false,
};
let hookReturn = {
  status: mockStatus,
  dataDescription: null as any,
  loading: false,
  error: null as string | null,
  setTelemetryEnabled: mockSetTelemetryEnabled,
  refresh: vi.fn(),
};

vi.mock('../../../../../src/renderer/src/hooks/privacy/useTelemetry', () => ({
  useTelemetry: () => hookReturn,
  default: () => hookReturn,
}));

// Mock useTranslation
vi.mock('../../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    tSettings: (key: string) => key,
    tCommon: (key: string) => key,
  }),
}));

// Mock lucide-react icons
vi.mock('lucide-react', () => ({
  AlertTriangle: (props: any) => (
    <span data-testid="alert-triangle-icon" {...props} />
  ),
  ChevronDown: (props: any) => <span {...props} />,
  ChevronRight: (props: any) => <span {...props} />,
  Info: (props: any) => <span {...props} />,
}));

// Mock UI components
vi.mock('../../../../../src/renderer/src/ui', () => ({
  Card: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  CardContent: ({ children, ...props }: any) => (
    <div {...props}>{children}</div>
  ),
  Switch: ({ checked, onCheckedChange, ...props }: any) => (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onCheckedChange(!checked)}
      {...props}
    />
  ),
  Label: ({ children, ...props }: any) => <label {...props}>{children}</label>,
  Button: ({ children, onClick, ...props }: any) => (
    <button onClick={onClick} {...props}>
      {children}
    </button>
  ),
  Alert: ({ children, ...props }: any) => (
    <div role="alert" {...props}>
      {children}
    </div>
  ),
  AlertDescription: ({ children, ...props }: any) => (
    <p {...props}>{children}</p>
  ),
  Dialog: ({ children, open }: any) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children, ...props }: any) => (
    <div {...props}>{children}</div>
  ),
  DialogDescription: ({ children }: any) => <p>{children}</p>,
  DialogFooter: ({ children, ...props }: any) => (
    <div {...props}>{children}</div>
  ),
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
  Badge: ({ children, ...props }: any) => <span {...props}>{children}</span>,
}));

import TelemetrySettings from '../../../../../src/renderer/src/components/settings/privacy/TelemetrySettings';

describe('TelemetrySettings (Story 28.4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hookReturn = {
      status: {
        enabled: false,
        optedInAt: null,
        optedOutAt: null,
        providerConfigured: false,
      },
      dataDescription: null,
      loading: false,
      error: null,
      setTelemetryEnabled: mockSetTelemetryEnabled,
      refresh: vi.fn(),
    };
  });

  describe('Enabled + provider configured (AC #1)', () => {
    beforeEach(() => {
      hookReturn.status = {
        enabled: true,
        optedInAt: '2026-03-01T00:00:00.000Z',
        optedOutAt: null,
        providerConfigured: true,
      };
    });

    it('should show "Enabled" badge', () => {
      render(<TelemetrySettings />);
      const badge = screen.getByTestId('telemetry-status-badge');
      expect(badge.textContent).toBe('telemetry.enabled');
    });

    it('should show active indicator (green dot)', () => {
      render(<TelemetrySettings />);
      const indicator = screen.getByTestId('telemetry-provider-active');
      expect(indicator).toBeDefined();
      expect(indicator.className).toContain('bg-green-500');
      expect(indicator.className).toContain('rounded-full');
    });

    it('should NOT show provider warning', () => {
      render(<TelemetrySettings />);
      expect(screen.queryByTestId('telemetry-provider-warning')).toBeNull();
    });
  });

  describe('Enabled + provider NOT configured (AC #2)', () => {
    beforeEach(() => {
      hookReturn.status = {
        enabled: true,
        optedInAt: '2026-03-01T00:00:00.000Z',
        optedOutAt: null,
        providerConfigured: false,
      };
    });

    it('should show "Enabled" badge', () => {
      render(<TelemetrySettings />);
      const badge = screen.getByTestId('telemetry-status-badge');
      expect(badge.textContent).toBe('telemetry.enabled');
    });

    it('should show provider warning Alert', () => {
      render(<TelemetrySettings />);
      const warning = screen.getByTestId('telemetry-provider-warning');
      expect(warning).toBeDefined();
      expect(warning.textContent).toContain('telemetry.providerNotConfigured');
    });

    it('should NOT show active indicator', () => {
      render(<TelemetrySettings />);
      expect(screen.queryByTestId('telemetry-provider-active')).toBeNull();
    });
  });

  describe('Disabled + provider configured (AC #3)', () => {
    beforeEach(() => {
      hookReturn.status = {
        enabled: false,
        optedInAt: null,
        optedOutAt: '2026-03-01T00:00:00.000Z',
        providerConfigured: true,
      };
    });

    it('should show "Disabled" badge', () => {
      render(<TelemetrySettings />);
      const badge = screen.getByTestId('telemetry-status-badge');
      expect(badge.textContent).toBe('telemetry.disabled');
    });

    it('should NOT show provider warning', () => {
      render(<TelemetrySettings />);
      expect(screen.queryByTestId('telemetry-provider-warning')).toBeNull();
    });

    it('should NOT show active indicator', () => {
      render(<TelemetrySettings />);
      expect(screen.queryByTestId('telemetry-provider-active')).toBeNull();
    });
  });

  describe('Disabled + provider NOT configured (AC #3)', () => {
    beforeEach(() => {
      hookReturn.status = {
        enabled: false,
        optedInAt: null,
        optedOutAt: null,
        providerConfigured: false,
      };
    });

    it('should show "Disabled" badge', () => {
      render(<TelemetrySettings />);
      const badge = screen.getByTestId('telemetry-status-badge');
      expect(badge.textContent).toBe('telemetry.disabled');
    });

    it('should NOT show provider warning', () => {
      render(<TelemetrySettings />);
      expect(screen.queryByTestId('telemetry-provider-warning')).toBeNull();
    });

    it('should NOT show active indicator', () => {
      render(<TelemetrySettings />);
      expect(screen.queryByTestId('telemetry-provider-active')).toBeNull();
    });
  });
});
