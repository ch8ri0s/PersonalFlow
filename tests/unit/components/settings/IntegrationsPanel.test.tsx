import { vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import IntegrationsPanel from '../../../../src/renderer/src/components/settings/panels/IntegrationsPanel';
import {
  IntegrationService,
  IntegrationActions,
} from '../../../../src/renderer/src/components/settings/types';
import { Mail } from 'lucide-react';
import {
  consumePendingOAuthConsentGrant,
  resetPendingConsentGrants,
} from '../../../../src/renderer/src/hooks/privacy/pendingConsentGrant';
import { createIntegrationServices } from '../../../../src/renderer/src/pages/settings/integrationServices';

// Mock lucide-react icons
// Unlisted icons fall through to the real module (the Story 54.1 card list
// pulls in Calendar / User / LinkedIn and the card's consent glyphs).
vi.mock('lucide-react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('lucide-react')>()),
  Mail: () => <div data-testid="mail-icon" />,
  BookUser: () => <div data-testid="book-user-icon" />,
  User: () => <div data-testid="user-icon" />,
  Calendar: () => <div data-testid="calendar-icon" />,
  Loader2: () => <div data-testid="loader-icon" />,
  Check: () => <div data-testid="check-icon" />,
  AlertCircle: () => <div data-testid="alert-icon" />,
  AlertTriangle: ({ className }: any) => (
    <span data-testid="alert-triangle-icon" className={className} />
  ),
  CheckCircle: () => <div data-testid="check-circle-icon" />,
  CheckCircle2: () => <div data-testid="check-circle2-icon" />,
  XCircle: () => <div data-testid="x-circle-icon" />,
  Info: () => <div data-testid="info-icon" />,
  ArrowRight: () => <div data-testid="arrow-right-icon" />,
  RefreshCw: () => <div data-testid="refresh-cw-icon" />,
  ChevronRight: () => <div data-testid="chevron-right-icon" />,
  FolderOpen: () => <div data-testid="folder-open-icon" />,
  HelpCircle: () => <div data-testid="help-circle-icon" />,
  Trash2: () => <div data-testid="trash-icon" />,
}));

// Mock MCPSettingsSection (tested separately)
vi.mock(
  '../../../../src/renderer/src/components/settings/panels/MCPSettingsSection',
  () => ({
    default: () => <div data-testid="mcp-settings-section" />,
  })
);

// Mock AppleContactsWelcomeModal
vi.mock(
  '../../../../src/renderer/src/components/settings/panels/AppleContactsWelcomeModal',
  () => ({
    AppleContactsWelcomeModal: ({ open, permissionBlocked }: any) =>
      open ? (
        <div
          data-testid="apple-contacts-welcome-modal"
          data-permission-blocked={String(!!permissionBlocked)}
        />
      ) : null,
  })
);

// Mock the consent disclosure dialog (Story 62.2) — its own contract is
// covered by tests/unit/components/settings/privacy/IntegrationConsentDialog
// and the gate hook's tests; here it only has to be observable.
vi.mock(
  '../../../../src/renderer/src/components/settings/privacy/IntegrationConsentDialog',
  () => ({
    default: ({ open, integrationType, onAllow, onCancel }: any) =>
      open ? (
        <div
          data-testid="integration-consent-dialog"
          data-integration-type={integrationType}
        >
          <button data-testid="integration-consent-allow" onClick={onAllow}>
            Allow
          </button>
          <button data-testid="integration-consent-cancel" onClick={onCancel}>
            Cancel
          </button>
        </div>
      ) : null,
  })
);

// Mock formatRelativeTime
vi.mock('../../../../src/renderer/src/utils/dateFormatters', () => ({
  formatRelativeTime: (date: any) => (date ? '2 hours ago' : ''),
  formatShortDate: (date: any) => (date ? 'Mar 1, 2026' : ''),
}));

// Mock IntegrationDetailDialog
vi.mock(
  '../../../../src/renderer/src/components/settings/panels/IntegrationDetailDialog',
  () => ({
    default: ({
      open,
      onOpenChange,
      service,
      onRefresh,
      onDisconnect,
      focusConsent,
    }: any) =>
      open && service ? (
        <div
          data-testid="integration-detail-dialog"
          data-focus-consent={String(focusConsent === true)}
        >
          <div data-testid="detail-service-name">{service.name}</div>
          <button
            data-testid="integration-detail-refresh-button"
            onClick={() => {
              onRefresh(service.id);
              onOpenChange(false);
            }}
          >
            Refresh
          </button>
          <button
            data-testid="integration-detail-disconnect-button"
            onClick={() => {
              onDisconnect(service.id);
              onOpenChange(false);
            }}
          >
            Disconnect
          </button>
          <button
            data-testid="detail-close-button"
            onClick={() => onOpenChange(false)}
          >
            Close
          </button>
        </div>
      ) : null,
  })
);

// Mock UI components
vi.mock('../../../../src/renderer/src/ui/Card', () => ({
  Card: ({ children, className, ...props }: any) => (
    <div className={className} {...props}>
      {children}
    </div>
  ),
  CardContent: ({ children, className }: any) => (
    <div className={className}>{children}</div>
  ),
  CardDescription: ({ children, className }: any) => (
    <div className={className}>{children}</div>
  ),
  CardHeader: ({ children, className }: any) => (
    <div className={className}>{children}</div>
  ),
  CardTitle: ({ children, className }: any) => (
    <div className={className}>{children}</div>
  ),
}));

vi.mock('../../../../src/renderer/src/ui/shadcn/button', () => ({
  Button: ({
    children,
    onClick,
    disabled,
    variant,
    className,
    'aria-label': ariaLabel,
    ...props
  }: any) => (
    <button
      onClick={onClick}
      disabled={disabled}
      className={className}
      data-variant={variant}
      aria-label={ariaLabel}
      {...props}
    >
      {children}
    </button>
  ),
}));

vi.mock('../../../../src/renderer/src/ui/Alert', () => ({
  Alert: ({ children, variant, className }: any) => (
    <div className={className} data-variant={variant}>
      {children}
    </div>
  ),
  AlertDescription: ({ children, className }: any) => (
    <div className={className}>{children}</div>
  ),
}));

vi.mock('../../../../src/renderer/src/ui/Badge', () => ({
  Badge: ({ children, variant, className }: any) => (
    <div className={className} data-variant={variant}>
      {children}
    </div>
  ),
}));

vi.mock('../../../../src/renderer/src/ui/shadcn/alert-dialog', () => {
  // Store onOpenChange callback to allow AlertDialogCancel to close dialog
  let onOpenChangeRef: ((open: boolean) => void) | null = null;
  return {
    AlertDialog: ({ open, onOpenChange, children }: any) => {
      if (open) onOpenChangeRef = onOpenChange;
      return open ? (
        <div data-testid="alert-dialog-root">{children}</div>
      ) : null;
    },
    AlertDialogContent: ({ children, ...props }: any) => (
      <div {...props}>{children}</div>
    ),
    AlertDialogHeader: ({ children }: any) => <div>{children}</div>,
    AlertDialogFooter: ({ children }: any) => <div>{children}</div>,
    AlertDialogTitle: ({ children }: any) => <div>{children}</div>,
    AlertDialogDescription: ({ children }: any) => <div>{children}</div>,
    AlertDialogCancel: ({ children, onClick, disabled, ...props }: any) => (
      <button
        onClick={(e: any) => {
          onClick?.(e);
          onOpenChangeRef?.(false);
        }}
        disabled={disabled}
        {...props}
      >
        {children}
      </button>
    ),
    AlertDialogAction: ({ children, onClick, disabled, ...props }: any) => (
      <button onClick={onClick} disabled={disabled} {...props}>
        {children}
      </button>
    ),
  };
});

vi.mock('../../../../src/renderer/src/ui/Separator', () => ({
  Separator: () => <hr />,
}));

// Mock useTranslation hook
vi.mock('../../../../src/renderer/src/hooks/app/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    tCommon: (key: string) => {
      const map: Record<string, string> = {
        comingSoon: 'Coming Soon',
        refresh: 'Refresh',
        cancel: 'Cancel',
      };
      return map[key] || key;
    },
    tCompanies: (key: string, params?: any) => {
      const map: Record<string, string> = {
        connectedAs: `Connected as ${params?.email}`,
        notConnectedTo: `Not connected to ${params?.name}`,
        lastSyncTime: `Last sync: ${params?.date}`,
        accessGranted: `Access granted: ${params?.date}`,
        viewContacts: 'View Contacts',
        refreshConnection: `Refresh connection to ${params?.name}`,
        removeConnection: `Remove connection to ${params?.name}`,
        removing: 'Removing...',
        remove: 'Remove',
        connectTo: `Connect to ${params?.name}`,
        connecting: 'Connecting...',
        failedToConnect: `Failed to connect to ${params?.service}`,
        failedToDisconnect: `Failed to disconnect from ${params?.service}`,
        connectionRefreshed: `Connection to ${params?.service} refreshed`,
        failedToRefresh: `Failed to refresh connection to ${params?.service}`,
        foundContacts: `Found ${params?.count} contacts`,
        failedToView: `Failed to view contacts for ${params?.service}`,
        connectedServices: 'Connected Services',
        manageIntegrations: 'Manage your integrations with external services',
        integrationComingSoon: `${params?.name} integration will be available in a future update`,
        viewDetails: 'View Details',
        disconnectTitle: `Disconnect ${params?.name}?`,
        disconnectDescription: `Are you sure you want to disconnect ${params?.name}? You can reconnect at any time.`,
        disconnect: 'Disconnect',
        disconnecting: 'Disconnecting...',
      };
      return map[key] || key;
    },
    tSettings: (key: string) => {
      const map: Record<string, string> = {
        connected: 'Connected',
        connect: 'Connect',
      };
      return map[key] || key;
    },
  }),
}));

import {
  resetHiddenSourcesForTests as resetHiddenSourcesForListTests,
  setHiddenSourcesForTests as setHiddenSourcesForListTests,
} from '../../../../src/renderer/src/hooks/app/useHiddenSources';

// Story 89.2 (AD-31): these tests pin today's behaviour, so they run with the
// hidden-sources list inactive; list-active tests switch it back on.
beforeEach(() => {
  setHiddenSourcesForListTests([]);
});
afterEach(() => {
  resetHiddenSourcesForListTests();
});

describe('IntegrationsPanel', () => {
  const mockOnShowMessage = vi.fn();

  const mockGmailService: IntegrationService = {
    id: 'gmail',
    name: 'Gmail',
    description: 'Connect your Gmail account to sync email interactions',
    icon: Mail,
    status: {
      connected: false,
    },
    isLoading: false,
  };

  const mockOffice365Service: IntegrationService = {
    id: 'office365',
    name: 'Office365',
    description: 'Connect your Office365 account for email and calendar sync',
    icon: Mail,
    status: {
      connected: false,
    },
    comingSoon: true,
  };

  const mockActions: IntegrationActions = {
    onConnect: vi.fn(),
    onDisconnect: vi.fn(),
    onRefresh: vi.fn(),
  };

  /**
   * Story 62.2: Connect for gmail/macContacts consults consent first. Most
   * cases here exercise the connect path itself, so consent reads as granted
   * by default; the gate's own describe block below drives the ungranted case.
   */
  function stubConsent(granted: boolean) {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockImplementation(
      (channel: string) =>
        Promise.resolve(
          channel === 'kg:privacy:hasConsent'
            ? { success: true, data: granted }
            : { success: true, data: null }
        )
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    resetPendingConsentGrants();
    stubConsent(true);
  });

  describe('Component Rendering', () => {
    it('should render integrations panel with services', () => {
      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText('Gmail')).toBeInTheDocument();
      expect(
        screen.getByText(
          'Connect your Gmail account to sync email interactions'
        )
      ).toBeInTheDocument();
    });

    it('should render service cards for each integration', () => {
      render(
        <IntegrationsPanel
          services={[mockGmailService, mockOffice365Service]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText('Gmail')).toBeInTheDocument();
      expect(screen.getByText('Office365')).toBeInTheDocument();
    });

    it('should display service descriptions', () => {
      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(
        screen.getByText(
          'Connect your Gmail account to sync email interactions'
        )
      ).toBeInTheDocument();
    });

    it('should render service icons', () => {
      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByTestId('mail-icon')).toBeInTheDocument();
    });
  });

  describe('Gmail Integration - Disconnected State', () => {
    it('should show Connect button when Gmail is not connected', () => {
      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText('Connect')).toBeInTheDocument();
      expect(screen.getByText('Not connected to Gmail')).toBeInTheDocument();
    });

    it('should call onConnect when Connect button is clicked', async () => {
      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      fireEvent.click(
        screen.getByRole('button', { name: /Connect to Gmail/i })
      );

      // Consent is read before the connect runs, so this is now async.
      await waitFor(() =>
        expect(mockActions.onConnect).toHaveBeenCalledWith('gmail')
      );
      expect(screen.queryByTestId('integration-consent-dialog')).toBeNull();
    });

    it('should show loading state during connection', () => {
      const loadingService = { ...mockGmailService, isLoading: true };

      render(
        <IntegrationsPanel
          services={[loadingService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByTestId('loader-icon')).toBeInTheDocument();
    });
  });

  describe('Gmail Integration - Connected State', () => {
    const connectedGmailService: IntegrationService = {
      ...mockGmailService,
      status: {
        connected: true,
        email: 'test@gmail.com',
        lastSync: new Date('2024-01-01T10:00:00Z'),
      },
    };

    it('should show connected status with email', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(
        screen.getByText('Connected as test@gmail.com')
      ).toBeInTheDocument();
    });

    it('should show last sync time', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText(/Last sync:/)).toBeInTheDocument();
    });

    it('should show Connected badge on the card when connected', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText('Connected')).toBeInTheDocument();
    });

    it('should show chevron icon indicating clickability', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByTestId('chevron-right-icon')).toBeInTheDocument();
    });

    it('should open detail dialog when connected card is clicked', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      fireEvent.click(screen.getByTestId('gmail-view-details-trigger'));

      expect(
        screen.getByTestId('integration-detail-dialog')
      ).toBeInTheDocument();
    });

    it('targets the consent row when Manage consent is clicked', () => {
      const blockedService: IntegrationService = {
        ...connectedGmailService,
        status: {
          ...connectedGmailService.status,
          consentBlocked: true,
        },
      };
      render(
        <IntegrationsPanel
          services={[blockedService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      fireEvent.click(screen.getByTestId('gmail-manage-consent'));

      expect(screen.getByTestId('integration-detail-dialog')).toHaveAttribute(
        'data-focus-consent',
        'true'
      );
    });

    it('should call onDisconnect via detail dialog disconnect button', async () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      // Open detail dialog
      fireEvent.click(screen.getByTestId('gmail-view-details-trigger'));
      // Click disconnect in detail dialog (opens confirmation)
      fireEvent.click(
        screen.getByTestId('integration-detail-disconnect-button')
      );
      expect(
        screen.getByTestId('disconnect-confirmation-dialog')
      ).toBeInTheDocument();

      // Confirm disconnect
      fireEvent.click(screen.getByTestId('disconnect-confirm-button'));

      await waitFor(() => {
        expect(mockActions.onDisconnect).toHaveBeenCalledWith('gmail');
      });
    });

    it('should call onRefresh via detail dialog refresh button', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      // Open detail dialog
      fireEvent.click(screen.getByTestId('gmail-view-details-trigger'));
      // Click refresh in detail dialog
      fireEvent.click(screen.getByTestId('integration-detail-refresh-button'));

      expect(mockActions.onRefresh).toHaveBeenCalledWith('gmail');
    });
  });

  describe('Disconnect Confirmation Dialog', () => {
    const connectedGmailService: IntegrationService = {
      ...mockGmailService,
      status: {
        connected: true,
        email: 'test@gmail.com',
      },
    };

    /** Helper: open detail dialog then click disconnect to trigger confirmation */
    const openDisconnectDialog = () => {
      fireEvent.click(screen.getByTestId('gmail-view-details-trigger'));
      fireEvent.click(
        screen.getByTestId('integration-detail-disconnect-button')
      );
    };

    it('should show confirmation dialog with service name', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      openDisconnectDialog();

      expect(screen.getByText('Disconnect Gmail?')).toBeInTheDocument();
      expect(
        screen.getByText(
          'Are you sure you want to disconnect Gmail? You can reconnect at any time.'
        )
      ).toBeInTheDocument();
    });

    it('should have Cancel and Disconnect buttons', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      openDisconnectDialog();

      expect(
        screen.getByTestId('disconnect-cancel-button')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('disconnect-confirm-button')
      ).toBeInTheDocument();
    });

    it('should show error message on disconnect failure', async () => {
      mockActions.onDisconnect.mockRejectedValue(new Error('Failed'));

      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      openDisconnectDialog();
      fireEvent.click(screen.getByTestId('disconnect-confirm-button'));

      await waitFor(() => {
        expect(mockOnShowMessage).toHaveBeenCalledWith(
          'error',
          'Failed to disconnect from Gmail'
        );
      });
    });

    it('should close disconnect dialog when cancel is clicked', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      openDisconnectDialog();
      expect(
        screen.getByTestId('disconnect-confirmation-dialog')
      ).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('disconnect-cancel-button'));

      expect(
        screen.queryByTestId('disconnect-confirmation-dialog')
      ).not.toBeInTheDocument();
      expect(mockActions.onDisconnect).not.toHaveBeenCalled();
    });
  });

  describe('Integration Detail View (AC4)', () => {
    const connectedGmailService: IntegrationService = {
      ...mockGmailService,
      status: {
        connected: true,
        email: 'test@gmail.com',
        lastSync: new Date('2024-01-01T10:00:00Z'),
      },
    };

    it('should open detail dialog when clicking on a connected integration', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      const detailTrigger = screen.getByTestId('gmail-view-details-trigger');
      fireEvent.click(detailTrigger);

      expect(
        screen.getByTestId('integration-detail-dialog')
      ).toBeInTheDocument();
      expect(screen.getByTestId('detail-service-name')).toHaveTextContent(
        'Gmail'
      );
    });

    it('should NOT have a detail trigger for disconnected integrations', () => {
      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(
        screen.queryByTestId('gmail-view-details-trigger')
      ).not.toBeInTheDocument();
    });

    it('should close detail dialog when close button is clicked', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      fireEvent.click(screen.getByTestId('gmail-view-details-trigger'));
      expect(
        screen.getByTestId('integration-detail-dialog')
      ).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('detail-close-button'));
      expect(
        screen.queryByTestId('integration-detail-dialog')
      ).not.toBeInTheDocument();
    });

    it('should use a semantic button element for detail trigger', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      const detailTrigger = screen.getByTestId('gmail-view-details-trigger');
      expect(detailTrigger.tagName).toBe('BUTTON');
      expect(detailTrigger).toHaveAttribute('type', 'button');
    });

    it('should open detail dialog when detail trigger is activated', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      const detailTrigger = screen.getByTestId('gmail-view-details-trigger');
      fireEvent.click(detailTrigger);

      expect(
        screen.getByTestId('integration-detail-dialog')
      ).toBeInTheDocument();
    });
  });

  describe('Coming Soon Integrations', () => {
    it('should show coming soon badge for future integrations', () => {
      render(
        <IntegrationsPanel
          services={[mockOffice365Service]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      // Coming soon text appears in both badge and content, so use getAllByText
      const comingSoonElements = screen.getAllByText('Coming Soon');
      expect(comingSoonElements.length).toBeGreaterThanOrEqual(1);
    });

    it('should not render connect button for coming soon integrations', () => {
      render(
        <IntegrationsPanel
          services={[mockOffice365Service]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      // Coming soon integrations don't render action buttons. Scoped to the
      // office365 card's own connect-button testid (rather than a
      // document-wide /Connect/i role query) because the panel also always
      // renders the independent LinkedIn DMA card, which has its own
      // (unrelated) Connect button — see LinkedInDmaCard.
      expect(
        screen.queryByTestId('office365-connect-button')
      ).not.toBeInTheDocument();
      // Coming soon text appears in both badge and content, so use getAllByText
      const comingSoonElements = screen.getAllByText('Coming Soon');
      expect(comingSoonElements.length).toBeGreaterThanOrEqual(1);
    });

    it('should display coming soon content for future integrations', () => {
      render(
        <IntegrationsPanel
          services={[mockOffice365Service]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(
        screen.getByText(
          'Office365 integration will be available in a future update'
        )
      ).toBeInTheDocument();
    });
  });

  describe('Multiple Services', () => {
    it('should render multiple integration services', () => {
      const services = [mockGmailService, mockOffice365Service];

      render(
        <IntegrationsPanel
          services={services}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText('Gmail')).toBeInTheDocument();
      expect(screen.getByText('Office365')).toBeInTheDocument();
    });

    it('should handle mixed connected and disconnected states', () => {
      const connectedGmail = {
        ...mockGmailService,
        status: { connected: true, email: 'test@gmail.com' },
      };

      render(
        <IntegrationsPanel
          services={[connectedGmail, mockOffice365Service]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(
        screen.getByText('Connected as test@gmail.com')
      ).toBeInTheDocument();
      expect(screen.getAllByText('Coming Soon')).toHaveLength(2);
    });
  });

  describe('Error Handling', () => {
    it('should handle missing service icon gracefully', () => {
      // Use a fallback icon component when icon is undefined
      const serviceWithoutIcon = {
        ...mockGmailService,
        icon: () => <div data-testid="fallback-icon" />,
      };

      render(
        <IntegrationsPanel
          services={[serviceWithoutIcon]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText('Gmail')).toBeInTheDocument();
      expect(screen.getByTestId('fallback-icon')).toBeInTheDocument();
    });

    it('should handle empty services array', () => {
      const { container } = render(
        <IntegrationsPanel
          services={[]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      // Component renders card container even when no services provided
      expect(container.querySelector('.space-y-4')).toBeInTheDocument();
    });

    it('should handle missing status gracefully', () => {
      const serviceWithoutStatus = {
        ...mockGmailService,
        status: { connected: false },
      };

      render(
        <IntegrationsPanel
          services={[serviceWithoutStatus]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText('Gmail')).toBeInTheDocument();
      expect(screen.getByText('Connect')).toBeInTheDocument();
    });
  });

  describe('Accessibility', () => {
    it('should have proper ARIA labels for buttons', () => {
      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      const connectButton = screen.getByRole('button', {
        name: /Connect to Gmail/i,
      });
      expect(connectButton).toBeInTheDocument();
    });

    it('should provide semantic structure with headings', () => {
      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      // Check that service names are rendered as headings
      expect(screen.getByText('Gmail')).toBeInTheDocument();
    });

    it('should handle keyboard navigation', () => {
      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      const connectButton = screen.getByRole('button', {
        name: /Connect to Gmail/i,
      });

      // Simulate keyboard interaction
      connectButton.focus();
      expect(document.activeElement).toBe(connectButton);
    });
  });

  describe('Integration Actions', () => {
    it('should call actions with correct service IDs', async () => {
      const connectedService = {
        ...mockGmailService,
        status: {
          connected: true,
          email: 'test@gmail.com',
        },
      };

      render(
        <IntegrationsPanel
          services={[connectedService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      // Open detail dialog, then disconnect via confirmation
      fireEvent.click(screen.getByTestId('gmail-view-details-trigger'));
      fireEvent.click(
        screen.getByTestId('integration-detail-disconnect-button')
      );
      fireEvent.click(screen.getByTestId('disconnect-confirm-button'));

      await waitFor(() => {
        expect(mockActions.onDisconnect).toHaveBeenCalledWith('gmail');
      });
    });

    it('should handle action errors gracefully', async () => {
      mockActions.onConnect.mockRejectedValue(new Error('Connection failed'));

      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      fireEvent.click(
        screen.getByRole('button', { name: /Connect to Gmail/i })
      );

      await waitFor(() => {
        expect(mockActions.onConnect).toHaveBeenCalledWith('gmail');
        expect(mockOnShowMessage).toHaveBeenCalledWith(
          'error',
          'Failed to connect to Gmail'
        );
      });
    });
  });

  // Story 62.2: the panel is the Integrations-card end of the consent gate.
  // What matters here is the wiring — that Connect cannot reach
  // `actions.onConnect` without a grant, and that a consent-write failure
  // does not surface as "Failed to connect to Gmail" in the panel banner.
  describe('Story 62.2 — consent disclosure gate', () => {
    beforeEach(() => {
      stubConsent(false);
    });

    it('opens the disclosure instead of connecting when consent is not granted', async () => {
      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      fireEvent.click(
        screen.getByRole('button', { name: /Connect to Gmail/i })
      );

      await waitFor(() =>
        expect(
          screen.getByTestId('integration-consent-dialog')
        ).toBeInTheDocument()
      );
      expect(screen.getByTestId('integration-consent-dialog')).toHaveAttribute(
        'data-integration-type',
        'gmail'
      );
      expect(mockActions.onConnect).not.toHaveBeenCalled();
      expect(mockOnShowMessage).not.toHaveBeenCalled();
    });

    it('connects after the grant is recorded on Allow', async () => {
      mockActions.onConnect.mockResolvedValue({
        oauthAttemptId: 'settings-oauth-state',
      });
      (window.kg.invoke as ReturnType<typeof vi.fn>).mockImplementation(
        (channel: string) => {
          if (channel === 'kg:privacy:hasConsent') {
            return Promise.resolve({ success: true, data: false });
          }
          return Promise.resolve({ success: true, data: null });
        }
      );

      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      fireEvent.click(
        screen.getByRole('button', { name: /Connect to Gmail/i })
      );
      await waitFor(() =>
        expect(
          screen.getByTestId('integration-consent-dialog')
        ).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('integration-consent-allow'));

      await waitFor(() =>
        expect(mockActions.onConnect).toHaveBeenCalledWith('gmail')
      );
      expect(window.kg.invoke).toHaveBeenCalledWith(
        'kg:privacy:grantConsent',
        expect.objectContaining({ integration_type: 'gmail' })
      );
      expect(
        consumePendingOAuthConsentGrant('gmail', 'settings-oauth-state')
      ).toBe(true);
    });

    // DW-252 — the panel forwards actions.onConsentGranted into the gate.
    it('refreshes the consent snapshot once after the grant on Allow', async () => {
      const onConsentGranted = vi.fn().mockResolvedValue(undefined);
      (window.kg.invoke as ReturnType<typeof vi.fn>).mockImplementation(
        (channel: string) => {
          if (channel === 'kg:privacy:hasConsent') {
            return Promise.resolve({ success: true, data: false });
          }
          return Promise.resolve({ success: true, data: null });
        }
      );

      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={{ ...mockActions, onConsentGranted }}
          onShowMessage={mockOnShowMessage}
        />
      );

      fireEvent.click(
        screen.getByRole('button', { name: /Connect to Gmail/i })
      );
      await waitFor(() =>
        expect(
          screen.getByTestId('integration-consent-dialog')
        ).toBeInTheDocument()
      );
      fireEvent.click(screen.getByTestId('integration-consent-allow'));

      await waitFor(() => expect(onConsentGranted).toHaveBeenCalledTimes(1));
      await waitFor(() =>
        expect(mockActions.onConnect).toHaveBeenCalledWith('gmail')
      );
      expect(onConsentGranted).toHaveBeenCalledTimes(1);
    });

    it('records a decline and connects nothing on Cancel', async () => {
      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      fireEvent.click(
        screen.getByRole('button', { name: /Connect to Gmail/i })
      );
      await waitFor(() =>
        expect(
          screen.getByTestId('integration-consent-dialog')
        ).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('integration-consent-cancel'));

      await waitFor(() =>
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'kg:privacy:declineConsent',
          { integration_type: 'gmail' }
        )
      );
      expect(screen.queryByTestId('integration-consent-dialog')).toBeNull();
      expect(mockActions.onConnect).not.toHaveBeenCalled();
      expect(window.kg.invoke).not.toHaveBeenCalledWith(
        'kg:privacy:grantConsent',
        expect.anything()
      );
    });

    it('AC6: a failed grant keeps the dialog open and skips the panel banner', async () => {
      (window.kg.invoke as ReturnType<typeof vi.fn>).mockImplementation(
        (channel: string) => {
          if (channel === 'kg:privacy:hasConsent') {
            return Promise.resolve({ success: true, data: false });
          }
          if (channel === 'kg:privacy:grantConsent') {
            return Promise.resolve({ success: false, error: 'write failed' });
          }
          return Promise.resolve({ success: true, data: null });
        }
      );

      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      fireEvent.click(
        screen.getByRole('button', { name: /Connect to Gmail/i })
      );
      await waitFor(() =>
        expect(
          screen.getByTestId('integration-consent-dialog')
        ).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('integration-consent-allow'));

      await waitFor(() =>
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'kg:privacy:grantConsent',
          expect.objectContaining({ integration_type: 'gmail' })
        )
      );
      expect(
        screen.getByTestId('integration-consent-dialog')
      ).toBeInTheDocument();
      expect(mockActions.onConnect).not.toHaveBeenCalled();
      // A consent-write failure must not be reported as a connect failure.
      expect(mockOnShowMessage).not.toHaveBeenCalled();
    });

    it('gates macContacts on its mac_contacts consent record', async () => {
      const macContactsService: IntegrationService = {
        id: 'macContacts',
        name: 'Apple Contacts',
        description: 'Sync with Apple Contacts app',
        icon: Mail,
        status: { connected: false },
        isLoading: false,
      };

      render(
        <IntegrationsPanel
          services={[macContactsService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      fireEvent.click(screen.getByTestId('macContacts-connect-button'));

      await waitFor(() =>
        expect(
          screen.getByTestId('integration-consent-dialog')
        ).toBeInTheDocument()
      );
      expect(screen.getByTestId('integration-consent-dialog')).toHaveAttribute(
        'data-integration-type',
        'mac_contacts'
      );
      expect(mockActions.onConnect).not.toHaveBeenCalled();
    });
  });

  describe('Story 54.1 — Outlook card', () => {
    const tSettingsKey = (key: string) => key;
    const baseStatuses = {
      gmailStatus: null,
      linkedinStatus: null,
      macContactsStatus: null,
      calendarStatus: null,
    };

    function renderWithOutlook(
      outlookStatus: IntegrationService['status'] | null
    ) {
      const services = createIntegrationServices(
        tSettingsKey,
        { ...baseStatuses, outlookStatus },
        () => false
      );
      return render(
        <IntegrationsPanel
          services={services}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );
    }

    it('renders the Outlook card, with its own icon, when configured', () => {
      renderWithOutlook({ configured: true, connected: false });

      expect(screen.getByTestId('outlook-connect-button')).toBeInTheDocument();
      expect(
        screen.getByText('integrationServices.outlook.name')
      ).toBeInTheDocument();
      expect(screen.getByTestId('book-user-icon')).toBeInTheDocument();
    });

    it.each([
      ['unconfigured', { configured: false, connected: false }],
      ['not reported', { connected: false }],
      ['not loaded', null],
    ])(
      'still renders the Outlook card when %s: the application ID is entered at connect time',
      (_label, outlookStatus) => {
        renderWithOutlook(outlookStatus);

        expect(
          screen.getByTestId('outlook-connect-button')
        ).toBeInTheDocument();
        expect(
          screen.getByText('integrationServices.outlook.name')
        ).toBeInTheDocument();
        // The rest of the list is unaffected.
        expect(screen.getByTestId('gmail-connect-button')).toBeInTheDocument();
      }
    );

    it('shows "connected as" for a connected account', () => {
      renderWithOutlook({
        configured: true,
        connected: true,
        email: 'ada@contoso.com',
      });

      expect(screen.getByText(/ada@contoso\.com/)).toBeInTheDocument();
    });

    it('keeps a connected Outlook card reachable when the build is unconfigured', () => {
      // A build without MICROSOFT_CLIENT_ID still holds an account connected
      // under another build: its card (Disconnect + consent row) must stay.
      renderWithOutlook({
        configured: false,
        connected: true,
        email: 'ada@contoso.com',
      });

      expect(screen.getByTestId('outlook-connected-card')).toBeInTheDocument();
      expect(screen.getByText(/ada@contoso\.com/)).toBeInTheDocument();
      // Connected variant: no Connect affordance for the unconfigured build.
      expect(screen.queryByTestId('outlook-connect-button')).toBeNull();
    });

    it('Connect opens the consent dialog with the outlook manifest first', async () => {
      stubConsent(false);
      renderWithOutlook({ configured: true, connected: false });

      fireEvent.click(screen.getByTestId('outlook-connect-button'));

      await waitFor(() =>
        expect(
          screen.getByTestId('integration-consent-dialog')
        ).toBeInTheDocument()
      );
      expect(screen.getByTestId('integration-consent-dialog')).toHaveAttribute(
        'data-integration-type',
        'outlook'
      );
      expect(mockActions.onConnect).not.toHaveBeenCalled();
    });

    it('Allow records the outlook grant, then starts the OAuth connect', async () => {
      stubConsent(false);
      mockActions.onConnect.mockResolvedValue({
        oauthAttemptId: 'outlook-oauth-state',
      });
      renderWithOutlook({ configured: true, connected: false });

      fireEvent.click(screen.getByTestId('outlook-connect-button'));
      await waitFor(() =>
        expect(
          screen.getByTestId('integration-consent-dialog')
        ).toBeInTheDocument()
      );
      fireEvent.click(screen.getByTestId('integration-consent-allow'));

      await waitFor(() =>
        expect(mockActions.onConnect).toHaveBeenCalledWith('outlook')
      );
      expect(window.kg.invoke).toHaveBeenCalledWith(
        'kg:privacy:grantConsent',
        expect.objectContaining({ integration_type: 'outlook' })
      );
      expect(
        consumePendingOAuthConsentGrant('outlook', 'outlook-oauth-state')
      ).toBe(true);
    });
  });

  describe('Forward Compatibility', () => {
    it('should handle future service properties gracefully', () => {
      const futureService = {
        ...mockGmailService,
        // Future properties that might be added
        category: 'email',
        priority: 1,
        healthCheck: { status: 'healthy', lastCheck: new Date() },
      } as any;

      render(
        <IntegrationsPanel
          services={[futureService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText('Gmail')).toBeInTheDocument();
    });

    it('should support extensible action types', () => {
      const extendedActions = {
        ...mockActions,
        onTest: vi.fn(),
        onConfigure: vi.fn(),
      } as any;

      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={extendedActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText('Connect')).toBeInTheDocument();
    });
  });

  describe('Apple Contacts Integration', () => {
    const mockMacContactsService: IntegrationService = {
      id: 'macContacts',
      name: 'Apple Contacts',
      description: 'Sync with Apple Contacts app',
      icon: Mail,
      status: {
        connected: false,
      },
      isLoading: false,
    };

    const connectedMacContactsService: IntegrationService = {
      ...mockMacContactsService,
      status: {
        connected: true,
        lastSync: new Date('2024-01-15T14:30:00Z'),
      },
    };

    it('should show pre-import state for connected Apple Contacts without lastImportAt', () => {
      render(
        <IntegrationsPanel
          services={[connectedMacContactsService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      // Pre-import state: connected card shows trigger button
      expect(
        screen.getByTestId('macContacts-view-details-trigger')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('macContacts-status-badge')
      ).toBeInTheDocument();
    });

    it('should trigger welcome modal after connect when no prior import', async () => {
      const mockMacContactsServiceDisconnected: IntegrationService = {
        id: 'macContacts',
        name: 'Apple Contacts',
        description: 'Sync with Apple Contacts app',
        icon: Mail,
        status: {
          connected: false,
        },
        isLoading: false,
      };

      // Mock settings check and status fetch for welcome modal trigger.
      // `data` is the raw stored value itself (or `null` when unset) --
      // never `{ value }` -- see settings-get-value-shape.test.ts.
      (window.kg.invoke as any).mockImplementation((channel: string) => {
        // Story 62.2: already-consented user, so connect runs without the
        // disclosure dialog.
        if (channel === 'kg:privacy:hasConsent') {
          return Promise.resolve({ success: true, data: true });
        }
        if (channel === 'kg:settings:get') {
          return Promise.resolve({ success: true, data: null });
        }
        if (channel === 'macContacts:getStatus') {
          return Promise.resolve({
            success: true,
            data: { sampleNames: ['Alice'], contactCount: 42, connected: true },
          });
        }
        return Promise.resolve({ success: true, data: null });
      });

      mockActions.onConnect.mockResolvedValue(undefined);

      render(
        <IntegrationsPanel
          services={[mockMacContactsServiceDisconnected]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      // Click connect
      fireEvent.click(screen.getByTestId('macContacts-connect-button'));

      await waitFor(() => {
        expect(
          screen.getByTestId('apple-contacts-welcome-modal')
        ).toBeInTheDocument();
      });
      expect(
        screen.getByTestId('apple-contacts-welcome-modal')
      ).toHaveAttribute('data-permission-blocked', 'false');
    });

    it('flags the welcome modal as permission-blocked when macOS has not authorized Contacts', async () => {
      // A host app without NSContactsUsageDescription (e.g. `npm run dev`
      // inside an editor terminal) leaves TCC at notDetermined: the status
      // carries no count, which must not read as an empty address book.
      (window.kg.invoke as any).mockImplementation((channel: string) => {
        if (channel === 'kg:privacy:hasConsent') {
          return Promise.resolve({ success: true, data: true });
        }
        if (channel === 'kg:settings:get') {
          return Promise.resolve({ success: true, data: null });
        }
        if (channel === 'macContacts:getStatus') {
          return Promise.resolve({
            success: true,
            data: { connected: false, permission: 'notDetermined' },
          });
        }
        return Promise.resolve({ success: true, data: null });
      });
      mockActions.onConnect.mockResolvedValue(undefined);

      render(
        <IntegrationsPanel
          services={[
            {
              id: 'macContacts',
              name: 'Apple Contacts',
              description: 'Sync with Apple Contacts app',
              icon: Mail,
              status: { connected: false },
              isLoading: false,
            },
          ]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      fireEvent.click(screen.getByTestId('macContacts-connect-button'));

      await waitFor(() => {
        expect(
          screen.getByTestId('apple-contacts-welcome-modal')
        ).toHaveAttribute('data-permission-blocked', 'true');
      });
    });

    it('should show post-import state for connected Apple Contacts with lastImportAt', () => {
      const postImportService: IntegrationService = {
        ...connectedMacContactsService,
        status: {
          ...connectedMacContactsService.status,
          lastImportAt: '2024-01-15T14:30:00Z',
          lastImportStats: {
            created: 10,
            updated: 5,
            conflicts: 2,
            errors: 0,
          },
        },
      };

      render(
        <IntegrationsPanel
          services={[postImportService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      // Post-import state: shows lastImport i18n key
      expect(screen.getByText(/lastImport/)).toBeInTheDocument();
    });
  });

  // Story 89.2 (AD-31): with the list active, only Apple Contacts (darwin)
  // stays; the LinkedIn DMA card is not offered.
  describe('Story 89.2 — hidden sources', () => {
    const FULL_LIST = ['gmail', 'linkedin', 'calendar', 'outlook'];
    const tKey = (key: string) => key;
    const noStatuses = {
      gmailStatus: null,
      linkedinStatus: null,
      macContactsStatus: null,
      calendarStatus: null,
      outlookStatus: null,
    };
    const isHiddenIn =
      (list: readonly string[]) =>
      (source: string): boolean =>
        list.includes(source);
    const realElectron = (window as any).electron;
    const setPlatform = (platform: string) => {
      (window as any).electron = { ...realElectron, platform };
    };

    afterEach(() => {
      (window as any).electron = realElectron;
    });

    it('lists only Apple Contacts on darwin while the list is active', () => {
      setPlatform('darwin');
      const ids = createIntegrationServices(
        tKey,
        noStatuses,
        isHiddenIn(FULL_LIST)
      ).map((service) => service.id);
      expect(ids).toEqual(['macContacts']);
    });

    it('lists no source card on another OS while the list is active', () => {
      setPlatform('win32');
      expect(
        createIntegrationServices(tKey, noStatuses, isHiddenIn(FULL_LIST))
      ).toEqual([]);
    });

    it('lists every card while the list is inactive', () => {
      setPlatform('darwin');
      const ids = createIntegrationServices(
        tKey,
        noStatuses,
        isHiddenIn([])
      ).map((service) => service.id);
      expect(ids).toEqual([
        'gmail',
        'linkedin',
        'macContacts',
        'calendar',
        'outlook',
      ]);
    });

    it('renders no Connected services card off macOS while the list is active, keeping the assistant section', () => {
      setHiddenSourcesForListTests(FULL_LIST);
      setPlatform('win32');
      render(
        <IntegrationsPanel
          services={createIntegrationServices(
            tKey,
            noStatuses,
            isHiddenIn(FULL_LIST)
          )}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.queryByTestId('integrations-panel')).toBeNull();
      expect(screen.getByTestId('mcp-settings-section')).toBeInTheDocument();
    });

    it('keeps the Connected services card with Apple Contacts on darwin and no LinkedIn DMA card while the list is active', () => {
      setHiddenSourcesForListTests(FULL_LIST);
      setPlatform('darwin');
      render(
        <IntegrationsPanel
          services={createIntegrationServices(
            tKey,
            noStatuses,
            isHiddenIn(FULL_LIST)
          )}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByTestId('integrations-panel')).toBeInTheDocument();
      expect(
        screen.getByTestId('macContacts-integration-card')
      ).toBeInTheDocument();
      expect(screen.queryAllByTestId(/^linkedin-dma/)).toHaveLength(0);
    });

    it('renders the LinkedIn DMA card while the list is inactive', async () => {
      render(
        <IntegrationsPanel
          services={[]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      await waitFor(() =>
        expect(screen.queryAllByTestId(/^linkedin-dma/).length).toBeGreaterThan(
          0
        )
      );
    });
  });
});
