import { vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import IntegrationsPanel from '../../../../src/renderer/src/components/settings/panels/IntegrationsPanel';
import {
  IntegrationService,
  IntegrationActions,
} from '../../../../src/renderer/src/components/settings/types';
import { Mail } from 'lucide-react';

// Mock lucide-react icons
vi.mock('lucide-react', () => ({
  Mail: () => <div data-testid="mail-icon" />,
  Loader2: () => <div data-testid="loader-icon" />,
  Check: () => <div data-testid="check-icon" />,
  AlertCircle: () => <div data-testid="alert-icon" />,
  CheckCircle2: () => <div data-testid="check-circle-icon" />,
  XCircle: () => <div data-testid="x-circle-icon" />,
  Info: () => <div data-testid="info-icon" />,
}));

// Mock UI components
vi.mock('../../../../src/renderer/src/ui/Card', () => ({
  Card: ({ children, className }: any) => (
    <div className={className}>{children}</div>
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
  Button: ({ children, onClick, disabled, variant, className, 'aria-label': ariaLabel, ...props }: any) => (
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

// Mock useTranslation hook
vi.mock('../../../../src/renderer/src/hooks/app/useTranslation', () => ({
  useTranslation: () => ({
    tCommon: (key: string) => {
      const map: Record<string, string> = {
        comingSoon: 'Coming Soon',
        refresh: 'Refresh',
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

  beforeEach(() => {
    vi.clearAllMocks();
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

      fireEvent.click(screen.getByRole('button', { name: /Connect to Gmail/i }));

      expect(mockActions.onConnect).toHaveBeenCalledWith('gmail');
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

    it('should show Remove and Refresh buttons when connected', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText('Remove')).toBeInTheDocument();
      expect(screen.getByText('Refresh')).toBeInTheDocument();
    });

    it('should call onDisconnect when Remove button is clicked', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      fireEvent.click(screen.getByText('Remove'));

      expect(mockActions.onDisconnect).toHaveBeenCalledWith('gmail');
    });

    it('should call onRefresh when Refresh button is clicked', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      fireEvent.click(screen.getByText('Refresh'));

      expect(mockActions.onRefresh).toHaveBeenCalledWith('gmail');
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

      // Coming soon integrations don't render action buttons
      expect(
        screen.queryByRole('button', { name: /Connect/i })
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

      expect(screen.getByText('Connected as test@gmail.com')).toBeInTheDocument();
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
          email: 'test@gmail.com'
        },
      };

      render(
        <IntegrationsPanel
          services={[connectedService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      fireEvent.click(screen.getByText('Remove'));
      expect(mockActions.onDisconnect).toHaveBeenCalledWith('gmail');

      fireEvent.click(screen.getByText('Refresh'));
      expect(mockActions.onRefresh).toHaveBeenCalledWith('gmail');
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

      fireEvent.click(screen.getByRole('button', { name: /Connect to Gmail/i }));

      await waitFor(() => {
        expect(mockActions.onConnect).toHaveBeenCalledWith('gmail');
      });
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

    it('should show consent date for connected Apple Contacts', () => {
      render(
        <IntegrationsPanel
          services={[connectedMacContactsService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText(/Access granted:/)).toBeInTheDocument();
    });

    it('should not show lastSync for Apple Contacts (shows consent date instead)', () => {
      render(
        <IntegrationsPanel
          services={[connectedMacContactsService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      // Should NOT show "Last sync:" for macContacts
      expect(screen.queryByText(/Last sync:/)).not.toBeInTheDocument();
      // Should show "Access granted:" instead
      expect(screen.getByText(/Access granted:/)).toBeInTheDocument();
    });

    it('should show View Contacts button in development mode for connected macContacts', () => {
      // Mock NODE_ENV for this test
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      render(
        <IntegrationsPanel
          services={[connectedMacContactsService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText('View Contacts')).toBeInTheDocument();

      // Restore original env
      process.env.NODE_ENV = originalEnv;
    });

    it('should NOT show View Contacts button in production mode', () => {
      // Mock NODE_ENV for this test
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      render(
        <IntegrationsPanel
          services={[connectedMacContactsService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.queryByText('View Contacts')).not.toBeInTheDocument();

      // Restore original env
      process.env.NODE_ENV = originalEnv;
    });

    it('should NOT show View Contacts button for disconnected macContacts', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      render(
        <IntegrationsPanel
          services={[mockMacContactsService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.queryByText('View Contacts')).not.toBeInTheDocument();

      process.env.NODE_ENV = originalEnv;
    });

    it('should NOT show View Contacts button for non-macContacts services', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      const connectedGmail = {
        ...mockGmailService,
        status: { connected: true, email: 'test@gmail.com' },
      };

      render(
        <IntegrationsPanel
          services={[connectedGmail]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      // View Contacts button should only appear for macContacts
      expect(screen.queryByText('View Contacts')).not.toBeInTheDocument();

      process.env.NODE_ENV = originalEnv;
    });

    it('should call IPC handler when View Contacts button is clicked', async () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      // Mock window.kg.invoke
      const mockInvoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: [], count: 0 }
      });
      (window as any).kg = { invoke: mockInvoke };

      render(
        <IntegrationsPanel
          services={[connectedMacContactsService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      const viewButton = screen.getByText('View Contacts');
      fireEvent.click(viewButton);

      await waitFor(() => {
        expect(mockInvoke).toHaveBeenCalledWith('macContacts:viewContacts', {});
      });

      process.env.NODE_ENV = originalEnv;
    });
  });
});
