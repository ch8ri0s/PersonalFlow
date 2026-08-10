// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
// Matcher TYPES (toBeInTheDocument/toHaveTextContent/toHaveAttribute). The
// runtime registration lives in tests/setup/vitest.setup.happydom.ts, but
// `tsconfig.json` excludes `tests/**`, so the global augmentation never
// reaches this file's program — the same per-file import every other
// component test uses (StreamlinedMergeDialog.test.tsx, ContextualTip.test.tsx).
import '@testing-library/jest-dom';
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
  status: 'disconnected' | 'connected' | 'expired' | 'consent_revoked';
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
  lifecycle_state:
    | 'disconnected'
    | 'connected'
    | 'paused'
    | 'consent_expiring'
    | 'consent_expired'
    | 'consent_revoked'
    | 'region_blocked'
    | 'error';
  auto_sync_enabled: boolean;
  cadence_days: number;
  region_blocked_at?: string | null;
  last_pull_truncated_count?: number | null;
}

const baseStatus = (overrides: Partial<DmaStatus> = {}): DmaStatus => ({
  connected: false,
  status: 'disconnected',
  eligible: true,
  attested: false,
  timezone_hint: false,
  consent: null,
  lifecycle_state: 'disconnected',
  auto_sync_enabled: true,
  cadence_days: 21,
  ...overrides,
});

let currentStatus: DmaStatus;
const dmaGetStatus = vi.fn();
const dmaSetAttestation = vi.fn();
const dmaStartOAuth = vi.fn();
const dmaDisconnect = vi.fn();
const dmaSetAutoSync = vi.fn();
const dmaSetCadence = vi.fn();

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
    case 'linkedin:dmaSetAutoSync':
      dmaSetAutoSync(params);
      currentStatus = {
        ...currentStatus,
        auto_sync_enabled: Boolean(params?.enabled),
        lifecycle_state: params?.enabled ? 'connected' : 'paused',
      };
      return Promise.resolve({
        success: true,
        data: { enabled: Boolean(params?.enabled) },
      });
    case 'linkedin:dmaSetCadence':
      dmaSetCadence(params);
      currentStatus = {
        ...currentStatus,
        cadence_days: Number(params?.cadence_days),
      };
      return Promise.resolve({
        success: true,
        data: { cadence_days: Number(params?.cadence_days) },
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

  describe('Story 59.4 — cadence + consent lifecycle', () => {
    const connectedStatus = (overrides: Partial<DmaStatus> = {}): DmaStatus =>
      baseStatus({
        attested: true,
        status: 'connected',
        connected: true,
        lifecycle_state: 'connected',
        consent: {
          granted: true,
          granted_at: '2026-01-01T00:00:00.000Z',
          expires_at: '2026-06-01T00:00:00.000Z',
          expired: false,
          expiring_soon: false,
        },
        ...overrides,
      });

    it('renders revoked consent honestly (not collapsed into expired/error) with a renew action', async () => {
      currentStatus = baseStatus({
        attested: true,
        status: 'consent_revoked',
        connected: false,
        lifecycle_state: 'consent_revoked',
        consent: null,
      });
      render(<LinkedInDmaCard />);

      const statusLine = await screen.findByTestId('linkedin-dma-status-line');
      expect(statusLine).toHaveTextContent('linkedinDma.statusRevoked');

      const renewButton = screen.getByTestId('linkedin-dma-renew-button');
      expect(renewButton).toBeInTheDocument();
      const disconnectButton = screen.getByTestId(
        'linkedin-dma-disconnect-button'
      );
      expect(disconnectButton).toBeInTheDocument();

      fireEvent.click(renewButton);
      await waitFor(() => {
        expect(dmaStartOAuth).toHaveBeenCalledTimes(1);
      });
    });

    it('shows the paused notice when connected but auto-sync is disabled', async () => {
      currentStatus = connectedStatus({
        auto_sync_enabled: false,
        lifecycle_state: 'paused',
      });
      render(<LinkedInDmaCard />);

      expect(
        await screen.findByTestId('linkedin-dma-paused-notice')
      ).toHaveTextContent('linkedinDma.statusPaused');
    });

    it('does not show the paused notice when auto-sync is enabled', async () => {
      currentStatus = connectedStatus({ auto_sync_enabled: true });
      render(<LinkedInDmaCard />);

      await screen.findByTestId('linkedin-dma-status-line');
      expect(
        screen.queryByTestId('linkedin-dma-paused-notice')
      ).not.toBeInTheDocument();
    });

    it('renders the auto-sync checkbox reflecting the current setting and toggles it', async () => {
      currentStatus = connectedStatus({ auto_sync_enabled: true });
      render(<LinkedInDmaCard />);

      const checkbox = (await screen.findByTestId(
        'linkedin-dma-autosync-checkbox'
      )) as HTMLInputElement;
      expect(checkbox.checked).toBe(true);

      fireEvent.click(checkbox);

      await waitFor(() => {
        expect(dmaSetAutoSync).toHaveBeenCalledWith({ enabled: false });
      });
    });

    it('renders the cadence select reflecting the current setting and changes it', async () => {
      currentStatus = connectedStatus({ cadence_days: 21 });
      render(<LinkedInDmaCard />);

      const select = (await screen.findByTestId(
        'linkedin-dma-cadence-select'
      )) as HTMLSelectElement;
      expect(select.value).toBe('21');

      fireEvent.change(select, { target: { value: '30' } });

      await waitFor(() => {
        expect(dmaSetCadence).toHaveBeenCalledWith({ cadence_days: 30 });
      });
    });

    describe('region_blocked (HTTP 403)', () => {
      const blockedStatus = (): DmaStatus =>
        connectedStatus({
          lifecycle_state: 'region_blocked',
          region_blocked_at: '2026-07-30T12:00:00.000Z',
        });

      it('renders the honest 403 copy and NOT the revoked copy', async () => {
        currentStatus = blockedStatus();
        render(<LinkedInDmaCard />);

        const statusLine = await screen.findByTestId(
          'linkedin-dma-status-line'
        );
        expect(statusLine).toHaveTextContent('linkedinDma.statusRegionBlocked');
        // We cannot tell a regional block from a withdrawn app permission
        // from a 403 alone — claiming "consent revoked" sends the user into
        // a reconnect loop that cannot succeed.
        expect(statusLine).not.toHaveTextContent('linkedinDma.statusRevoked');
        expect(
          screen.queryByText(/linkedinDma\.statusRevoked/)
        ).not.toBeInTheDocument();
        expect(
          screen.queryByText(/linkedinDma\.statusConnectedUntil/)
        ).not.toBeInTheDocument();
      });

      it('offers BOTH remedies: the residency attestation checkbox and a reconnect action', async () => {
        currentStatus = blockedStatus();
        render(<LinkedInDmaCard />);

        expect(
          await screen.findByTestId('linkedin-dma-region-blocked-remedies')
        ).toHaveTextContent('linkedinDma.regionBlockedRemedies');
        expect(
          screen.getByTestId('linkedin-dma-attestation-checkbox')
        ).toBeInTheDocument();

        const renewButton = screen.getByTestId('linkedin-dma-renew-button');
        expect(renewButton).toHaveAttribute(
          'aria-label',
          'linkedinDma.renewConsent'
        );

        fireEvent.click(renewButton);
        await waitFor(() => {
          expect(dmaStartOAuth).toHaveBeenCalledTimes(1);
        });
      });
    });

    describe('truncation notice', () => {
      it('shows a one-line note with the synced count when the last pull was truncated', async () => {
        currentStatus = connectedStatus({ last_pull_truncated_count: 2000 });
        render(<LinkedInDmaCard />);

        expect(
          await screen.findByTestId('linkedin-dma-truncation-notice')
        ).toHaveTextContent('linkedinDma.pullTruncated:{"count":2000}');
      });

      it('shows nothing when the last pull was not truncated', async () => {
        currentStatus = connectedStatus({ last_pull_truncated_count: null });
        render(<LinkedInDmaCard />);

        await screen.findByTestId('linkedin-dma-status-line');
        expect(
          screen.queryByTestId('linkedin-dma-truncation-notice')
        ).not.toBeInTheDocument();
      });
    });

    it('does not render sync controls when disconnected', async () => {
      currentStatus = baseStatus({ attested: true });
      render(<LinkedInDmaCard />);

      await screen.findByTestId('linkedin-dma-status-line');
      expect(
        screen.queryByTestId('linkedin-dma-autosync-checkbox')
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('linkedin-dma-cadence-select')
      ).not.toBeInTheDocument();
    });
  });
});
