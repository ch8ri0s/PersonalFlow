import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import IntegrationsPanel from '../../../../src/renderer/src/components/settings/panels/IntegrationsPanel';
import { IntegrationService, IntegrationActions } from '../../../../src/renderer/src/components/settings/types';
import { Mail } from 'lucide-react';

// Mock lucide-react icons
jest.mock('lucide-react', () => ({
  Mail: () => <div data-testid="mail-icon" />,
  Loader2: () => <div data-testid="loader-icon" />,
  Check: () => <div data-testid="check-icon" />,
  AlertCircle: () => <div data-testid="alert-icon" />,
}));

// Mock UI components
jest.mock('../../../../src/renderer/src/components/ui/card', () => ({
  Card: ({ children, className }: any) => <div className={className}>{children}</div>,
  CardContent: ({ children, className }: any) => <div className={className}>{children}</div>,
  CardDescription: ({ children, className }: any) => <div className={className}>{children}</div>,
  CardHeader: ({ children, className }: any) => <div className={className}>{children}</div>,
  CardTitle: ({ children, className }: any) => <div className={className}>{children}</div>,
}));

jest.mock('../../../../src/renderer/src/components/ui/button', () => ({
  Button: ({ children, onClick, disabled, variant, className }: any) => (
    <button 
      onClick={onClick} 
      disabled={disabled} 
      className={className}
      data-variant={variant}
    >
      {children}
    </button>
  ),
}));

jest.mock('../../../../src/renderer/src/components/ui/alert', () => ({
  Alert: ({ children, variant, className }: any) => <div className={className} data-variant={variant}>{children}</div>,
  AlertDescription: ({ children, className }: any) => <div className={className}>{children}</div>,
}));

describe('IntegrationsPanel', () => {
  const mockOnShowMessage = jest.fn();
  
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
    onConnect: jest.fn(),
    onDisconnect: jest.fn(),
    onRefresh: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Component Rendering', () => {
    it('should render integrations panel with title', () => {
      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText('Third-Party Integrations')).toBeInTheDocument();
      expect(screen.getByText('Connect external services to enhance your workflow')).toBeInTheDocument();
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

      expect(screen.getByText('Connect your Gmail account to sync email interactions')).toBeInTheDocument();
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

      expect(screen.getByText('Connect Gmail')).toBeInTheDocument();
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

      fireEvent.click(screen.getByText('Connect Gmail'));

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

      expect(screen.getByText('Connected as test@gmail.com')).toBeInTheDocument();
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

    it('should show Disconnect and Refresh buttons when connected', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText('Disconnect')).toBeInTheDocument();
      expect(screen.getByText('Refresh')).toBeInTheDocument();
    });

    it('should call onDisconnect when Disconnect button is clicked', () => {
      render(
        <IntegrationsPanel
          services={[connectedGmailService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      fireEvent.click(screen.getByText('Disconnect'));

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

      expect(screen.getByText('Coming soon')).toBeInTheDocument();
    });

    it('should disable Connect button for coming soon integrations', () => {
      render(
        <IntegrationsPanel
          services={[mockOffice365Service]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      const connectButton = screen.getByRole('button', { name: /Connect Office365/i });
      expect(connectButton).toBeDisabled();
    });

    it('should not call onConnect for disabled coming soon integrations', () => {
      render(
        <IntegrationsPanel
          services={[mockOffice365Service]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      const connectButton = screen.getByRole('button', { name: /Connect Office365/i });
      fireEvent.click(connectButton);

      expect(mockActions.onConnect).not.toHaveBeenCalled();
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
      expect(screen.getByText('Coming soon')).toBeInTheDocument();
    });
  });

  describe('Error Handling', () => {
    it('should handle missing service icon gracefully', () => {
      const serviceWithoutIcon = { ...mockGmailService, icon: undefined };

      render(
        <IntegrationsPanel
          services={[serviceWithoutIcon as any]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText('Gmail')).toBeInTheDocument();
    });

    it('should handle empty services array', () => {
      render(
        <IntegrationsPanel
          services={[]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText('Third-Party Integrations')).toBeInTheDocument();
    });

    it('should handle missing status gracefully', () => {
      const serviceWithoutStatus = { ...mockGmailService, status: undefined };

      render(
        <IntegrationsPanel
          services={[serviceWithoutStatus as any]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText('Gmail')).toBeInTheDocument();
      expect(screen.getByText('Connect Gmail')).toBeInTheDocument();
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

      const connectButton = screen.getByRole('button', { name: /Connect Gmail/i });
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

      expect(screen.getByText('Third-Party Integrations')).toBeInTheDocument();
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

      const connectButton = screen.getByRole('button', { name: /Connect Gmail/i });
      
      // Simulate keyboard interaction
      connectButton.focus();
      expect(document.activeElement).toBe(connectButton);
    });
  });

  describe('Integration Actions', () => {
    it('should call actions with correct service IDs', async () => {
      const connectedService = {
        ...mockGmailService,
        status: { connected: true, email: 'test@gmail.com' },
      };

      render(
        <IntegrationsPanel
          services={[connectedService]}
          actions={mockActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      fireEvent.click(screen.getByText('Disconnect'));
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

      fireEvent.click(screen.getByText('Connect Gmail'));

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
        onTest: jest.fn(),
        onConfigure: jest.fn(),
      } as any;

      render(
        <IntegrationsPanel
          services={[mockGmailService]}
          actions={extendedActions}
          onShowMessage={mockOnShowMessage}
        />
      );

      expect(screen.getByText('Connect Gmail')).toBeInTheDocument();
    });
  });
});