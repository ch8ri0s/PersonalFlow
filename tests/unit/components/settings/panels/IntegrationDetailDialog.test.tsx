import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import IntegrationDetailDialog from '../../../../../src/renderer/src/components/settings/panels/IntegrationDetailDialog';
import type { IntegrationService } from '../../../../../src/renderer/src/components/settings/types';
import { Mail } from 'lucide-react';

// Mock lucide-react icons
vi.mock('lucide-react', () => ({
  Mail: (props: any) => <div data-testid="mail-icon" {...props} />,
  CheckCircle2: (props: any) => (
    <div data-testid="check-circle-icon" {...props} />
  ),
  XCircle: (props: any) => <div data-testid="x-circle-icon" {...props} />,
  ArrowRight: (props: any) => <div data-testid="arrow-right-icon" {...props} />,
  RefreshCw: (props: any) => <div data-testid="refresh-cw-icon" {...props} />,
  Clock: (props: any) => <div data-testid="clock-icon" {...props} />,
  AlertTriangle: (props: any) => (
    <div data-testid="alert-triangle-icon" {...props} />
  ),
  Trash2: (props: any) => <div data-testid="trash2-icon" {...props} />,
  Loader2: (props: any) => <div data-testid="loader-icon" {...props} />,
  ShieldAlert: (props: any) => <div data-testid="shield-alert" {...props} />,
  ShieldCheck: (props: any) => <div data-testid="shield-check" {...props} />,
  ShieldOff: (props: any) => <div data-testid="shield-off" {...props} />,
}));

// Mock UI components
vi.mock('../../../../../src/renderer/src/ui', () => ({
  Dialog: ({ open, onOpenChange, children }: any) =>
    open ? <div data-testid="dialog-root">{children}</div> : null,
  DialogContent: ({ children, ...props }: any) => (
    <div {...props}>{children}</div>
  ),
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children, className }: any) => (
    <div className={className}>{children}</div>
  ),
  DialogDescription: ({ children }: any) => (
    <div data-testid="dialog-description">{children}</div>
  ),
  Badge: ({ children, variant, className, ...props }: any) => (
    <span className={className} data-variant={variant} {...props}>
      {children}
    </span>
  ),
  Button: ({ children, onClick, disabled, variant, ...props }: any) => (
    <button
      onClick={onClick}
      disabled={disabled}
      data-variant={variant}
      {...props}
    >
      {children}
    </button>
  ),
  Separator: () => <hr />,
  AlertDialog: ({ open, children }: any) =>
    open ? <div data-testid="alert-dialog-root">{children}</div> : null,
  AlertDialogContent: ({ children, ...props }: any) => (
    <div {...props}>{children}</div>
  ),
  AlertDialogHeader: ({ children }: any) => <div>{children}</div>,
  AlertDialogTitle: ({ children }: any) => <div>{children}</div>,
  AlertDialogDescription: ({ children, asChild, ...props }: any) =>
    asChild ? (
      <div data-testid="alert-dialog-description" {...props}>
        {children}
      </div>
    ) : (
      <div data-testid="alert-dialog-description" {...props}>
        {children}
      </div>
    ),
  AlertDialogFooter: ({ children }: any) => <div>{children}</div>,
  AlertDialogCancel: ({ children, disabled, ...props }: any) => (
    <button disabled={disabled} {...props}>
      {children}
    </button>
  ),
  AlertDialogAction: ({ children, disabled, onClick, ...props }: any) => (
    <button disabled={disabled} onClick={onClick} {...props}>
      {children}
    </button>
  ),
}));

// Mock IntegrationConsentDialog so opening review does not pull manifest IPC
vi.mock(
  '../../../../../src/renderer/src/components/settings/privacy/IntegrationConsentDialog',
  () => ({
    default: ({ open }: any) =>
      open ? <div data-testid="integration-consent-dialog" /> : null,
  })
);

// Mock hooks with controllable returns
const mockManifest = vi.fn();
const mockConsents = vi.fn();

vi.mock(
  '../../../../../src/renderer/src/hooks/privacy/useIntegrationManifest',
  () => ({
    useIntegrationManifest: (type: string) => mockManifest(type),
  })
);

vi.mock('../../../../../src/renderer/src/hooks/useConsent', () => ({
  useConsent: () => mockConsents(),
}));

// Mock useTranslation
vi.mock('../../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    tCommon: (key: string) => {
      const map: Record<string, string> = { refresh: 'Refresh' };
      return map[key] || key;
    },
    tCompanies: (key: string, params?: any) => {
      const map: Record<string, string> = {
        integrationDetails: 'Integration Details',
        integrationDetailsDescription: `Details for ${params?.name}`,
        connectionInfo: 'Connection Information',
        status: 'Status',
        account: 'Account',
        lastSynced: 'Last Synced',
        never: 'Never',
        consentGranted: 'Consent Granted',
        notConnectedTo: `Not connected to ${params?.name}`,
        permissionsAndScopes: 'Permissions & Scopes',
        syncDirection: 'Sync Direction',
        dataAccessed: 'Data Accessed',
        dataNotAccessed: 'Data Not Accessed',
        syncHistory: 'Sync History',
        itemsSynced: `${params?.count} items synced`,
        configurationOptions: 'Configuration',
        autoSyncEnabled: 'Auto-sync enabled',
        disconnect: 'Disconnect',
      };
      return map[key] || key;
    },
    tSettings: (key: string) => {
      const map: Record<string, string> = { connected: 'Connected' };
      return map[key] || key;
    },
  }),
}));

// Story 54.2 — the Outlook "Sync now" section is unit-tested on its own.
vi.mock(
  '../../../../../src/renderer/src/components/settings/panels/OutlookSyncSection',
  () => ({
    OutlookSyncSection: () => <div data-testid="outlook-sync-section" />,
  })
);

// DW-252 — record the props the dialog hands the (real) Apple panel.
const applePanelProps = vi.fn();
vi.mock(
  '../../../../../src/renderer/src/components/settings/panels/AppleContactsSyncPanel',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../../../../src/renderer/src/components/settings/panels/AppleContactsSyncPanel')
      >();
    return {
      AppleContactsSyncPanel: (props: Record<string, unknown>) => {
        applePanelProps(props);
        return React.createElement(actual.AppleContactsSyncPanel, props);
      },
    };
  }
);

// Mock window.kg.invoke
const mockInvoke = vi.fn();

beforeEach(() => {
  window.kg = { invoke: mockInvoke } as any;
  mockInvoke.mockResolvedValue({ success: false });
  mockManifest.mockReturnValue({
    manifest: null,
    isLoading: false,
    error: null,
  });
  mockConsents.mockReturnValue({
    consents: [],
    isLoading: false,
    error: null,
    grantConsent: vi.fn(),
    revokeConsent: vi.fn(),
    hasConsent: vi.fn(),
    refresh: vi.fn(),
  });
  vi.clearAllMocks();
});

describe('IntegrationDetailDialog', () => {
  const connectedGmail: IntegrationService = {
    id: 'gmail',
    name: 'Gmail',
    description: 'Gmail integration',
    icon: Mail,
    status: {
      connected: true,
      email: 'user@gmail.com',
      lastSync: new Date('2025-01-15T10:00:00Z'),
    },
  };

  const disconnectedService: IntegrationService = {
    id: 'linkedin',
    name: 'LinkedIn',
    description: 'LinkedIn integration',
    icon: Mail,
    status: { connected: false },
  };

  const macContactsService: IntegrationService = {
    id: 'macContacts',
    name: 'Apple Contacts',
    description: 'macOS Contacts',
    icon: Mail,
    status: {
      connected: true,
      lastSync: new Date('2025-01-10T08:00:00Z'),
    },
  };

  const defaultProps = {
    open: true,
    onOpenChange: vi.fn(),
    onRefresh: vi.fn(),
    onDisconnect: vi.fn(),
  };

  describe('Outlook sync slot (Story 54.2)', () => {
    const outlook = (connected: boolean): IntegrationService => ({
      id: 'outlook',
      name: 'Outlook',
      description: 'Microsoft 365',
      icon: Mail,
      status: { connected, configured: true },
    });

    it('shows the Sync now section for a connected Outlook account', () => {
      render(
        <IntegrationDetailDialog {...defaultProps} service={outlook(true)} />
      );
      expect(screen.getByTestId('outlook-sync-section')).toBeInTheDocument();
    });

    it('hides it when Outlook is not connected, and for every other service', () => {
      const { rerender } = render(
        <IntegrationDetailDialog {...defaultProps} service={outlook(false)} />
      );
      expect(screen.queryByTestId('outlook-sync-section')).toBeNull();
      rerender(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(screen.queryByTestId('outlook-sync-section')).toBeNull();
    });

    it('drops the static "Auto-sync enabled" claim: Outlook owns a real switch (Story 54.5)', () => {
      render(
        <IntegrationDetailDialog {...defaultProps} service={outlook(true)} />
      );
      expect(
        screen.queryByTestId('integration-detail-configuration')
      ).toBeNull();
      expect(screen.queryByText('Auto-sync enabled')).toBeNull();
    });
  });

  describe('Rendering', () => {
    it('returns null when service is null', () => {
      const { container } = render(
        <IntegrationDetailDialog {...defaultProps} service={null} />
      );
      expect(container.innerHTML).toBe('');
    });

    it('does not render when open is false', () => {
      const { container } = render(
        <IntegrationDetailDialog
          {...defaultProps}
          open={false}
          service={connectedGmail}
        />
      );
      expect(container.innerHTML).toBe('');
    });

    it('renders dialog with correct testid when open with a service', () => {
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(
        screen.getByTestId('integration-detail-dialog')
      ).toBeInTheDocument();
    });

    it('renders dialog description with service name', () => {
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(screen.getByTestId('dialog-description')).toHaveTextContent(
        'Details for Gmail'
      );
    });
  });

  describe('Connection Information', () => {
    it('renders connection info section', () => {
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(
        screen.getByTestId('integration-detail-connection-info')
      ).toBeInTheDocument();
    });

    it('shows Connected badge when service is connected', () => {
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      const badge = screen.getByTestId('integration-detail-status-badge');
      expect(badge).toHaveTextContent('Connected');
    });

    it('shows Not connected badge when service is disconnected', () => {
      render(
        <IntegrationDetailDialog
          {...defaultProps}
          service={disconnectedService}
        />
      );
      const badge = screen.getByTestId('integration-detail-status-badge');
      expect(badge).toHaveTextContent('Not connected to LinkedIn');
    });

    it('displays account email when available', () => {
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      const email = screen.getByTestId('integration-detail-email');
      expect(email).toHaveTextContent('user@gmail.com');
    });

    it('threads onConsentGranted into the Apple Contacts panel (DW-252)', () => {
      const onConsentGranted = vi.fn().mockResolvedValue(undefined);
      render(
        <IntegrationDetailDialog
          {...defaultProps}
          service={macContactsService}
          onConsentGranted={onConsentGranted}
        />
      );
      expect(applePanelProps).toHaveBeenLastCalledWith(
        expect.objectContaining({ onConsentGranted })
      );
    });

    it('does not display account email when not available', () => {
      render(
        <IntegrationDetailDialog
          {...defaultProps}
          service={macContactsService}
        />
      );
      expect(
        screen.queryByTestId('integration-detail-email')
      ).not.toBeInTheDocument();
    });

    it('displays last sync date when available', () => {
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      const lastSync = screen.getByTestId('integration-detail-last-sync');
      expect(lastSync.textContent).not.toBe('Never');
    });

    it('displays Never when no last sync', () => {
      const noSyncService: IntegrationService = {
        ...connectedGmail,
        status: { connected: true },
      };
      render(
        <IntegrationDetailDialog {...defaultProps} service={noSyncService} />
      );
      const lastSync = screen.getByTestId('integration-detail-last-sync');
      expect(lastSync).toHaveTextContent('Never');
    });

    it('displays Revoke when consent is granted (rewritten Story 62.5 AC8)', () => {
      mockConsents.mockReturnValue({
        consents: [
          {
            integrationType: 'gmail',
            granted: true,
            scopes: [],
            grantedAt: '2025-01-01T00:00:00Z',
            revokedAt: null,
            source: 'user_granted',
          },
        ],
        isLoading: false,
        error: null,
        grantConsent: vi.fn(),
        revokeConsent: vi.fn(),
        hasConsent: vi.fn(),
        refresh: vi.fn(),
      });
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(screen.getByTestId('integration-consent-row')).toBeInTheDocument();
      expect(
        screen.getByTestId('integration-consent-revoke')
      ).toBeInTheDocument();
      expect(
        screen.queryByTestId('integration-detail-consent-date')
      ).not.toBeInTheDocument();
    });

    it('displays Review and allow when no consent record (rewritten Story 62.5 AC8)', () => {
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(
        screen.getByTestId('integration-consent-review-and-allow')
      ).toBeInTheDocument();
      expect(
        screen.queryByTestId('integration-detail-consent-date')
      ).not.toBeInTheDocument();
    });

    it('focuses the consent row when opened from Manage consent', async () => {
      render(
        <IntegrationDetailDialog
          {...defaultProps}
          service={connectedGmail}
          focusConsent
        />
      );

      const target = screen.getByTestId('integration-consent-focus-target');
      await waitFor(() => expect(target).toHaveFocus());
    });

    it('displays Review and allow for a revoked consent fixture', () => {
      mockConsents.mockReturnValue({
        consents: [
          {
            integrationType: 'gmail',
            granted: false,
            scopes: [],
            grantedAt: '2025-01-01T00:00:00Z',
            revokedAt: '2026-01-01T00:00:00Z',
            source: 'user_granted',
          },
        ],
        isLoading: false,
        error: null,
        grantConsent: vi.fn(),
        revokeConsent: vi.fn(),
        hasConsent: vi.fn(),
        refresh: vi.fn(),
      });
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(
        screen.getByTestId('integration-consent-review-and-allow')
      ).toBeInTheDocument();
      expect(
        screen.queryByTestId('integration-consent-revoke')
      ).not.toBeInTheDocument();
      expect(
        screen.getByTestId('integration-consent-badge').textContent
      ).not.toContain('Consent Granted');
    });

    it('AC3: revoke confirm never calls the dialog onDisconnect prop', async () => {
      const onDisconnect = vi.fn();
      const revokeConsent = vi.fn().mockResolvedValue(undefined);
      mockConsents.mockReturnValue({
        consents: [
          {
            integrationType: 'gmail',
            granted: true,
            scopes: [],
            grantedAt: '2025-01-01T00:00:00Z',
            revokedAt: null,
            source: 'user_granted',
          },
        ],
        isLoading: false,
        error: null,
        grantConsent: vi.fn(),
        revokeConsent,
        hasConsent: vi.fn(),
        refresh: vi.fn(),
      });
      render(
        <IntegrationDetailDialog
          {...defaultProps}
          service={connectedGmail}
          onDisconnect={onDisconnect}
        />
      );
      fireEvent.click(screen.getByTestId('integration-consent-revoke'));
      fireEvent.click(screen.getByTestId('integration-consent-revoke-confirm'));
      await waitFor(() => {
        expect(revokeConsent).toHaveBeenCalledWith('gmail');
      });
      expect(onDisconnect).not.toHaveBeenCalled();
    });

    it('renders the IntegrationConsentRow for outlook (Story 54.1)', () => {
      const outlook: IntegrationService = {
        ...connectedGmail,
        id: 'outlook',
        name: 'Outlook',
      };
      mockConsents.mockReturnValue({
        consents: [
          {
            integrationType: 'outlook',
            granted: true,
            scopes: ['read_contacts'],
            grantedAt: '2026-10-06T00:00:00Z',
            revokedAt: null,
            source: 'user_granted',
          },
        ],
        isLoading: false,
        error: null,
        grantConsent: vi.fn(),
        revokeConsent: vi.fn(),
        hasConsent: vi.fn(),
        refresh: vi.fn(),
      });
      render(<IntegrationDetailDialog {...defaultProps} service={outlook} />);
      expect(screen.getByTestId('integration-consent-row')).toBeInTheDocument();
      expect(
        screen.getByTestId('integration-consent-revoke')
      ).toBeInTheDocument();
    });

    it('does not render IntegrationConsentRow for linkedin', () => {
      const linkedin: IntegrationService = {
        ...connectedGmail,
        id: 'linkedin',
        name: 'LinkedIn',
      };
      render(<IntegrationDetailDialog {...defaultProps} service={linkedin} />);
      expect(
        screen.queryByTestId('integration-consent-row')
      ).not.toBeInTheDocument();
    });

    it('handles a realistic six-record consents array from getAllConsents', () => {
      mockConsents.mockReturnValue({
        consents: [
          {
            integrationType: 'gmail',
            granted: true,
            scopes: [],
            grantedAt: '2025-01-01T00:00:00Z',
            revokedAt: null,
            source: 'user_granted',
          },
          {
            integrationType: 'mac_contacts',
            granted: false,
            scopes: [],
            grantedAt: null,
            revokedAt: null,
            source: 'user_granted',
          },
          {
            integrationType: 'linkedin',
            granted: false,
            scopes: [],
            grantedAt: null,
            revokedAt: null,
            source: 'user_granted',
          },
          {
            integrationType: 'calendar',
            granted: false,
            scopes: [],
            grantedAt: null,
            revokedAt: null,
            source: 'user_granted',
          },
          {
            integrationType: 'opik',
            granted: false,
            scopes: [],
            grantedAt: null,
            revokedAt: null,
            source: 'user_granted',
          },
          {
            integrationType: 'other',
            granted: false,
            scopes: [],
            grantedAt: null,
            revokedAt: null,
            source: 'user_granted',
          },
        ],
        isLoading: false,
        error: null,
        grantConsent: vi.fn(),
        revokeConsent: vi.fn(),
        hasConsent: vi.fn(),
        refresh: vi.fn(),
      });
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(
        screen.getByTestId('integration-consent-revoke')
      ).toBeInTheDocument();
    });
  });

  describe('Service ID to integration type mapping', () => {
    it('maps macContacts to mac_contacts for manifest lookup', () => {
      render(
        <IntegrationDetailDialog
          {...defaultProps}
          service={macContactsService}
        />
      );
      expect(mockManifest).toHaveBeenCalledWith('mac_contacts');
    });

    it('maps gmail to gmail for manifest lookup', () => {
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(mockManifest).toHaveBeenCalledWith('gmail');
    });

    it('maps outlook to outlook for manifest lookup', () => {
      render(
        <IntegrationDetailDialog
          {...defaultProps}
          service={{ ...connectedGmail, id: 'outlook', name: 'Outlook' }}
        />
      );
      expect(mockManifest).toHaveBeenCalledWith('outlook');
    });

    it('maps linkedin to linkedin for manifest lookup', () => {
      render(
        <IntegrationDetailDialog
          {...defaultProps}
          service={disconnectedService}
        />
      );
      expect(mockManifest).toHaveBeenCalledWith('linkedin');
    });
  });

  describe('Permissions & Data Access', () => {
    const manifestData = {
      integrationType: 'gmail',
      displayNameKey: 'Gmail',
      summaryKey: 'summary',
      syncDirection: 'read_only',
      syncDirectionKey: 'integrations.syncDirection.readOnly',
      accessedData: [
        { labelKey: 'integrations.gmail.email', descriptionKey: 'desc1' },
        { labelKey: 'integrations.gmail.contacts', descriptionKey: 'desc2' },
      ],
      notAccessedData: [
        { labelKey: 'integrations.gmail.drafts', descriptionKey: 'desc3' },
      ],
      dataFlowDescriptionKey: 'flow',
      learnMoreContentKey: 'learn',
    };

    it('renders permissions section when manifest is available', () => {
      mockManifest.mockReturnValue({
        manifest: manifestData,
        isLoading: false,
        error: null,
      });
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(
        screen.getByTestId('integration-detail-permissions')
      ).toBeInTheDocument();
    });

    it('does not render permissions section when no manifest', () => {
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(
        screen.queryByTestId('integration-detail-permissions')
      ).not.toBeInTheDocument();
    });

    it('renders accessed data list items', () => {
      mockManifest.mockReturnValue({
        manifest: manifestData,
        isLoading: false,
        error: null,
      });
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(screen.getByText('integrations.gmail.email')).toBeInTheDocument();
      expect(
        screen.getByText('integrations.gmail.contacts')
      ).toBeInTheDocument();
    });

    it('renders not accessed data list items', () => {
      mockManifest.mockReturnValue({
        manifest: manifestData,
        isLoading: false,
        error: null,
      });
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(screen.getByText('integrations.gmail.drafts')).toBeInTheDocument();
    });

    it('renders sync direction text', () => {
      mockManifest.mockReturnValue({
        manifest: manifestData,
        isLoading: false,
        error: null,
      });
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(screen.getByText(/Sync Direction/)).toBeInTheDocument();
    });

    it('shows ArrowRight icon for read_only sync direction', () => {
      mockManifest.mockReturnValue({
        manifest: manifestData,
        isLoading: false,
        error: null,
      });
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(screen.getByTestId('arrow-right-icon')).toBeInTheDocument();
    });

    it('shows RefreshCw icon for read_write sync direction', () => {
      const rwManifest = { ...manifestData, syncDirection: 'read_write' };
      mockManifest.mockReturnValue({
        manifest: rwManifest,
        isLoading: false,
        error: null,
      });
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(screen.getByTestId('refresh-cw-icon')).toBeInTheDocument();
    });
  });

  describe('Sync History', () => {
    const syncEvents = [
      {
        syncType: 'full',
        startTime: '2025-01-15T09:00:00Z',
        endTime: '2025-01-15T09:05:00Z',
        success: true,
        itemCount: 42,
      },
      {
        syncType: 'incremental',
        startTime: '2025-01-14T09:00:00Z',
        endTime: '2025-01-14T09:01:00Z',
        success: false,
        itemCount: 0,
        error: 'Connection timeout',
      },
    ];

    it('renders sync history section when connected and events exist', async () => {
      mockInvoke.mockResolvedValue({ success: true, data: syncEvents });
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      await waitFor(() => {
        expect(
          screen.getByTestId('integration-detail-sync-history')
        ).toBeInTheDocument();
      });
    });

    it('does not render sync history when no events', () => {
      mockInvoke.mockResolvedValue({ success: true, data: [] });
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(
        screen.queryByTestId('integration-detail-sync-history')
      ).not.toBeInTheDocument();
    });

    it('does not render sync history for disconnected service', () => {
      render(
        <IntegrationDetailDialog
          {...defaultProps}
          service={disconnectedService}
        />
      );
      expect(
        screen.queryByTestId('integration-detail-sync-history')
      ).not.toBeInTheDocument();
    });

    it('displays sync type badges', async () => {
      mockInvoke.mockResolvedValue({ success: true, data: syncEvents });
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      await waitFor(() => {
        expect(screen.getByText('full')).toBeInTheDocument();
        expect(screen.getByText('incremental')).toBeInTheDocument();
      });
    });

    it('displays item count for successful syncs', async () => {
      mockInvoke.mockResolvedValue({ success: true, data: syncEvents });
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      await waitFor(() => {
        expect(screen.getByText('42 items synced')).toBeInTheDocument();
      });
    });

    it('displays error message for failed syncs', async () => {
      mockInvoke.mockResolvedValue({ success: true, data: syncEvents });
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      await waitFor(() => {
        expect(screen.getByText('Connection timeout')).toBeInTheDocument();
      });
    });

    it('calls connector:get-recent-syncs IPC with correct params', async () => {
      mockInvoke.mockResolvedValue({ success: true, data: [] });
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      await waitFor(() => {
        expect(mockInvoke).toHaveBeenCalledWith('connector:get-recent-syncs', {
          name: 'gmail',
          limit: 10,
        });
      });
    });

    it('silently handles IPC errors for sync history', async () => {
      mockInvoke.mockRejectedValue(new Error('IPC failed'));
      // Should not throw
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      await waitFor(() => {
        expect(
          screen.queryByTestId('integration-detail-sync-history')
        ).not.toBeInTheDocument();
      });
    });

    it('does not fetch sync history when dialog is closed', () => {
      mockInvoke.mockResolvedValue({ success: true, data: syncEvents });
      render(
        <IntegrationDetailDialog
          {...defaultProps}
          open={false}
          service={connectedGmail}
        />
      );
      expect(mockInvoke).not.toHaveBeenCalledWith(
        'connector:get-recent-syncs',
        expect.anything()
      );
    });
  });

  describe('Configuration Options', () => {
    it('renders configuration section when service is connected', () => {
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(
        screen.getByTestId('integration-detail-configuration')
      ).toBeInTheDocument();
    });

    it('does not render configuration section when service is disconnected', () => {
      render(
        <IntegrationDetailDialog
          {...defaultProps}
          service={disconnectedService}
        />
      );
      expect(
        screen.queryByTestId('integration-detail-configuration')
      ).not.toBeInTheDocument();
    });

    it('shows auto-sync enabled text', () => {
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(screen.getByText('Auto-sync enabled')).toBeInTheDocument();
    });
  });

  describe('Actions', () => {
    it('renders action buttons when service is connected', () => {
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(
        screen.getByTestId('integration-detail-refresh-button')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('integration-detail-disconnect-button')
      ).toBeInTheDocument();
    });

    it('does not render action buttons when service is disconnected', () => {
      render(
        <IntegrationDetailDialog
          {...defaultProps}
          service={disconnectedService}
        />
      );
      expect(
        screen.queryByTestId('integration-detail-refresh-button')
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('integration-detail-disconnect-button')
      ).not.toBeInTheDocument();
    });

    it('calls onRefresh and closes dialog on refresh click', () => {
      const onRefresh = vi.fn();
      const onOpenChange = vi.fn();
      render(
        <IntegrationDetailDialog
          {...defaultProps}
          service={connectedGmail}
          onRefresh={onRefresh}
          onOpenChange={onOpenChange}
        />
      );
      fireEvent.click(screen.getByTestId('integration-detail-refresh-button'));
      expect(onRefresh).toHaveBeenCalledWith('gmail');
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('calls onDisconnect and closes dialog on disconnect click', () => {
      const onDisconnect = vi.fn();
      const onOpenChange = vi.fn();
      render(
        <IntegrationDetailDialog
          {...defaultProps}
          service={connectedGmail}
          onDisconnect={onDisconnect}
          onOpenChange={onOpenChange}
        />
      );
      fireEvent.click(
        screen.getByTestId('integration-detail-disconnect-button')
      );
      expect(onDisconnect).toHaveBeenCalledWith('gmail');
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  describe('Accessibility', () => {
    it('includes DialogDescription for screen readers', () => {
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      expect(screen.getByTestId('dialog-description')).toBeInTheDocument();
    });

    it('marks decorative icons with aria-hidden', () => {
      const manifestData = {
        integrationType: 'gmail',
        displayNameKey: 'Gmail',
        summaryKey: 'summary',
        syncDirection: 'read_only',
        syncDirectionKey: 'key',
        accessedData: [{ labelKey: 'email', descriptionKey: 'd' }],
        notAccessedData: [],
        dataFlowDescriptionKey: 'flow',
        learnMoreContentKey: 'learn',
      };
      mockManifest.mockReturnValue({
        manifest: manifestData,
        isLoading: false,
        error: null,
      });
      render(
        <IntegrationDetailDialog {...defaultProps} service={connectedGmail} />
      );
      const arrowIcon = screen.getByTestId('arrow-right-icon');
      expect(arrowIcon).toHaveAttribute('aria-hidden', 'true');
    });
  });
});
