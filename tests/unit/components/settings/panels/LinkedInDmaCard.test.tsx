// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import LinkedInDmaCard from '../../../../../src/renderer/src/components/settings/panels/LinkedInDmaCard';

// Mock lucide-react icons used by the card
vi.mock('lucide-react', () => ({
  AlertTriangle: (props: any) => (
    <div data-testid="alert-triangle-icon" {...props} />
  ),
  Loader2: (props: any) => <div data-testid="loader-icon" {...props} />,
}));

// Mock the local LinkedIn brand icon
vi.mock(
  '../../../../../src/renderer/src/components/icons/LinkedInIcon',
  () => ({
    LinkedInIcon: (props: any) => (
      <div data-testid="linkedin-icon" {...props} />
    ),
  })
);

// Mock UI primitives — pass-through so tests can drive them without Radix
// portals/focus-trap machinery (mirrors StreamlinedMergeDialog.test.tsx).
vi.mock('../../../../../src/renderer/src/ui', () => ({
  Badge: ({ children, ...props }: any) => <span {...props}>{children}</span>,
  Button: ({ children, onClick, disabled, ...props }: any) => (
    <button onClick={onClick} disabled={disabled} {...props}>
      {children}
    </button>
  ),
  Checkbox: ({ checked, onCheckedChange, ...props }: any) => (
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onCheckedChange?.(e.target.checked)}
      {...props}
    />
  ),
  Dialog: ({ open, children }: any) =>
    open ? <div data-testid="dialog-root">{children}</div> : null,
  DialogContent: ({ children, ...props }: any) => (
    <div {...props}>{children}</div>
  ),
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <div>{children}</div>,
  DialogDescription: ({ children }: any) => (
    <div data-testid="dialog-description">{children}</div>
  ),
  DialogFooter: ({ children }: any) => <div>{children}</div>,
}));

// Mock useTranslation — return the raw key (with params appended when
// present) so assertions target stable literal keys, same pattern as
// HardwareProfileCard.test.tsx.
vi.mock('../../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    tCommon: (key: string) => key,
    tSettings: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

interface DmaStatus {
  connected: boolean;
  status: 'disconnected' | 'connected' | 'expired';
  eligible: boolean;
  attested: boolean;
  timezone_hint: boolean;
  consent: {
    granted: boolean;
    granted_at: string;
    expires_at: string;
    expired: boolean;
    expiring_soon: boolean;
  } | null;
  integration_id?: string;
}

const baseStatus = (overrides: Partial<DmaStatus> = {}): DmaStatus => ({
  connected: false,
  status: 'disconnected',
  eligible: true,
  attested: false,
  timezone_hint: false,
  consent: null,
  ...overrides,
});

let currentStatus: DmaStatus;
const dmaGetStatus = vi.fn();
const dmaSetAttestation = vi.fn();
const dmaStartOAuth = vi.fn();
const dmaDisconnect = vi.fn();

const mockInvoke = vi.fn((channel: string, params?: any) => {
  switch (channel) {
    case 'linkedin:dmaGetStatus':
      dmaGetStatus();
      return Promise.resolve({ success: true, data: currentStatus });
    case 'linkedin:dmaSetAttestation':
      dmaSetAttestation(params);
      currentStatus = { ...currentStatus, attested: params?.attested };
      return Promise.resolve({
        success: true,
        data: { attested: params?.attested },
      });
    case 'linkedin:dmaStartOAuth':
      dmaStartOAuth();
      return Promise.resolve({
        success: true,
        data: {
          auth_url: 'https://linkedin.example/oauth',
          state: 's',
          integration_id: 'i1',
        },
      });
    case 'linkedin:dmaDisconnect':
      dmaDisconnect(params);
      return Promise.resolve({
        success: true,
        data: {
          disconnected: true,
          source_records_deleted: Boolean(params?.delete_source_records),
        },
      });
    default:
      return Promise.resolve({ success: false });
  }
});

beforeEach(() => {
  vi.clearAllMocks();
  currentStatus = baseStatus();
  (globalThis as any).kg = { invoke: mockInvoke };
});

describe('LinkedInDmaCard', () => {
  it('disables Connect and shows the geo-gate explanation when not attested', async () => {
    currentStatus = baseStatus({ attested: false });
    render(<LinkedInDmaCard />);

    const connectButton = await screen.findByTestId(
      'linkedin-dma-connect-button'
    );
    expect(connectButton).toBeDisabled();
    expect(
      screen.getByTestId('linkedin-dma-geo-gate-explanation')
    ).toHaveTextContent('linkedinDma.geoGateExplanation');
  });

  it('enables Connect once attested and invokes dmaStartOAuth on click', async () => {
    currentStatus = baseStatus({ attested: true });
    render(<LinkedInDmaCard />);

    const connectButton = await screen.findByTestId(
      'linkedin-dma-connect-button'
    );
    expect(connectButton).not.toBeDisabled();

    fireEvent.click(connectButton);

    await waitFor(() => {
      expect(dmaStartOAuth).toHaveBeenCalledTimes(1);
    });
    expect(mockInvoke).toHaveBeenCalledWith('linkedin:dmaStartOAuth', {});
  });

  it('renders expired consent as expired (not connected) with a renew action', async () => {
    currentStatus = baseStatus({
      attested: true,
      status: 'expired',
      connected: false,
      consent: {
        granted: true,
        granted_at: '2026-01-01T00:00:00.000Z',
        expires_at: '2026-02-01T00:00:00.000Z',
        expired: true,
        expiring_soon: false,
      },
    });
    render(<LinkedInDmaCard />);

    const statusLine = await screen.findByTestId('linkedin-dma-status-line');
    expect(statusLine).toHaveTextContent('linkedinDma.statusExpired');
    expect(screen.queryByText(/statusConnectedUntil/)).not.toBeInTheDocument();

    const renewButton = screen.getByTestId('linkedin-dma-renew-button');
    expect(renewButton).toBeInTheDocument();

    fireEvent.click(renewButton);
    await waitFor(() => {
      expect(dmaStartOAuth).toHaveBeenCalledTimes(1);
    });
  });

  describe('disconnect confirmation dialog', () => {
    const connectedStatus = (): DmaStatus =>
      baseStatus({
        attested: true,
        status: 'connected',
        connected: true,
        consent: {
          granted: true,
          granted_at: '2026-01-01T00:00:00.000Z',
          expires_at: '2026-06-01T00:00:00.000Z',
          expired: false,
          expiring_soon: false,
        },
      });

    it('calls dmaDisconnect with delete_source_records=false when confirmed without checking the box', async () => {
      currentStatus = connectedStatus();
      render(<LinkedInDmaCard />);

      const disconnectButton = await screen.findByTestId(
        'linkedin-dma-disconnect-button'
      );
      fireEvent.click(disconnectButton);

      const confirmButton = await screen.findByTestId(
        'linkedin-dma-disconnect-confirm'
      );
      fireEvent.click(confirmButton);

      await waitFor(() => {
        expect(dmaDisconnect).toHaveBeenCalledTimes(1);
      });
      expect(dmaDisconnect).toHaveBeenCalledWith({
        delete_source_records: false,
      });
    });

    it('calls dmaDisconnect with delete_source_records=true when the checkbox is checked', async () => {
      currentStatus = connectedStatus();
      render(<LinkedInDmaCard />);

      const disconnectButton = await screen.findByTestId(
        'linkedin-dma-disconnect-button'
      );
      fireEvent.click(disconnectButton);

      const deleteCheckbox = await screen.findByTestId(
        'linkedin-dma-delete-source-records-checkbox'
      );
      fireEvent.click(deleteCheckbox);

      const confirmButton = screen.getByTestId(
        'linkedin-dma-disconnect-confirm'
      );
      fireEvent.click(confirmButton);

      await waitFor(() => {
        expect(dmaDisconnect).toHaveBeenCalledTimes(1);
      });
      expect(dmaDisconnect).toHaveBeenCalledWith({
        delete_source_records: true,
      });
    });
  });
});
