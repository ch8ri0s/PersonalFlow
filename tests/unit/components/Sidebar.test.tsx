import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Sidebar } from '../../../src/renderer/src/components/Sidebar';
import { MemoryRouter } from 'react-router-dom';

// Mock the translation hook
jest.mock('../../../src/renderer/src/hooks/useTranslation', () => ({
  useTranslation: jest.fn(() => ({
    tNav: jest.fn((key: string) => {
      const translations: Record<string, string> = {
        'dashboard': 'Dashboard',
        'contacts': 'Contacts',
        'organizations': 'Organizations',
        'tasks': 'Tasks',
        'timeline': 'Timeline',
        'reminders': 'Reminders',
        'reports': 'Reports',
        'settings': 'Settings',
        'collapse': 'Collapse sidebar',
        'expand': 'Expand sidebar',
      };
      return translations[key] || key;
    }),
    tCommon: jest.fn((key: string) => {
      const translations: Record<string, string> = {
        'menu': 'Menu',
        'navigation': 'Navigation',
      };
      return translations[key] || key;
    }),
  })),
}));

// Mock react-router-dom hooks
const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/dashboard' }),
}));

// Mock Lucide React icons
jest.mock('lucide-react', () => ({
  Home: () => <div data-testid="home-icon">Home</div>,
  Users: () => <div data-testid="users-icon">Users</div>,
  Building: () => <div data-testid="building-icon">Building</div>,
  CheckSquare: () => <div data-testid="check-square-icon">CheckSquare</div>,
  Clock: () => <div data-testid="clock-icon">Clock</div>,
  Bell: () => <div data-testid="bell-icon">Bell</div>,
  BarChart3: () => <div data-testid="bar-chart-icon">BarChart</div>,
  Settings: () => <div data-testid="settings-icon">Settings</div>,
  ChevronLeft: () => <div data-testid="chevron-left-icon">ChevronLeft</div>,
  ChevronRight: () => <div data-testid="chevron-right-icon">ChevronRight</div>,
  Menu: () => <div data-testid="menu-icon">Menu</div>,
}));

// Mock UI components
jest.mock('../../../src/renderer/src/components/ui/button', () => ({
  Button: ({ children, onClick, variant, size, className, ...props }: any) => (
    <button 
      onClick={onClick} 
      className={`btn ${variant} ${size} ${className}`}
      {...props}
    >
      {children}
    </button>
  ),
}));

jest.mock('../../../src/renderer/src/components/ui/tooltip', () => ({
  Tooltip: ({ children }: any) => children,
  TooltipContent: ({ children }: any) => <div role="tooltip">{children}</div>,
  TooltipProvider: ({ children }: any) => children,
  TooltipTrigger: ({ children }: any) => children,
}));

// Wrapper component for router context
const RouterWrapper = ({ children, initialEntries = ['/dashboard'] }: any) => (
  <MemoryRouter initialEntries={initialEntries}>
    {children}
  </MemoryRouter>
);

describe('Sidebar', () => {
  const defaultProps = {
    isCollapsed: false,
    onToggleCollapse: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Rendering', () => {
    test('should render sidebar with all navigation items', () => {
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      expect(screen.getByText('Dashboard')).toBeInTheDocument();
      expect(screen.getByText('Contacts')).toBeInTheDocument();
      expect(screen.getByText('Organizations')).toBeInTheDocument();
      expect(screen.getByText('Tasks')).toBeInTheDocument();
      expect(screen.getByText('Timeline')).toBeInTheDocument();
      expect(screen.getByText('Reminders')).toBeInTheDocument();
      expect(screen.getByText('Reports')).toBeInTheDocument();
      expect(screen.getByText('Settings')).toBeInTheDocument();
    });

    test('should render navigation icons', () => {
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      expect(screen.getByTestId('home-icon')).toBeInTheDocument();
      expect(screen.getByTestId('users-icon')).toBeInTheDocument();
      expect(screen.getByTestId('building-icon')).toBeInTheDocument();
      expect(screen.getByTestId('check-square-icon')).toBeInTheDocument();
      expect(screen.getByTestId('clock-icon')).toBeInTheDocument();
      expect(screen.getByTestId('bell-icon')).toBeInTheDocument();
      expect(screen.getByTestId('bar-chart-icon')).toBeInTheDocument();
      expect(screen.getByTestId('settings-icon')).toBeInTheDocument();
    });

    test('should render collapse/expand toggle button', () => {
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      const toggleButton = screen.getByRole('button', { name: /collapse sidebar/i });
      expect(toggleButton).toBeInTheDocument();
    });

    test('should show expanded state by default', () => {
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      // Text should be visible in expanded state
      expect(screen.getByText('Dashboard')).toBeInTheDocument();
      expect(screen.getByText('Contacts')).toBeInTheDocument();
    });

    test('should show collapsed state when isCollapsed is true', () => {
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} isCollapsed={true} />
        </RouterWrapper>
      );
      
      // Icons should still be visible but text might be hidden
      expect(screen.getByTestId('home-icon')).toBeInTheDocument();
      expect(screen.getByTestId('users-icon')).toBeInTheDocument();
      
      // Toggle button should show expand text
      expect(screen.getByRole('button', { name: /expand sidebar/i })).toBeInTheDocument();
    });
  });

  describe('Navigation', () => {
    test('should navigate to dashboard when dashboard item is clicked', async () => {
      const user = userEvent.setup();
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      const dashboardLink = screen.getByText('Dashboard');
      await user.click(dashboardLink);
      
      expect(mockNavigate).toHaveBeenCalledWith('/dashboard');
    });

    test('should navigate to contacts when contacts item is clicked', async () => {
      const user = userEvent.setup();
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      const contactsLink = screen.getByText('Contacts');
      await user.click(contactsLink);
      
      expect(mockNavigate).toHaveBeenCalledWith('/contacts');
    });

    test('should navigate to organizations when organizations item is clicked', async () => {
      const user = userEvent.setup();
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      const organizationsLink = screen.getByText('Organizations');
      await user.click(organizationsLink);
      
      expect(mockNavigate).toHaveBeenCalledWith('/organizations');
    });

    test('should navigate to settings when settings item is clicked', async () => {
      const user = userEvent.setup();
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      const settingsLink = screen.getByText('Settings');
      await user.click(settingsLink);
      
      expect(mockNavigate).toHaveBeenCalledWith('/settings');
    });

    test('should handle navigation to all menu items', async () => {
      const user = userEvent.setup();
      const menuItems = [
        { text: 'Dashboard', path: '/dashboard' },
        { text: 'Contacts', path: '/contacts' },
        { text: 'Organizations', path: '/organizations' },
        { text: 'Tasks', path: '/tasks' },
        { text: 'Timeline', path: '/timeline' },
        { text: 'Reminders', path: '/reminders' },
        { text: 'Reports', path: '/reports' },
        { text: 'Settings', path: '/settings' },
      ];

      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );

      for (const item of menuItems) {
        const link = screen.getByText(item.text);
        await user.click(link);
        expect(mockNavigate).toHaveBeenCalledWith(item.path);
      }
    });
  });

  describe('Active State', () => {
    test('should highlight active navigation item based on current route', () => {
      // Mock useLocation to return contacts path
      jest.doMock('react-router-dom', () => ({
        ...jest.requireActual('react-router-dom'),
        useNavigate: () => mockNavigate,
        useLocation: () => ({ pathname: '/contacts' }),
      }));

      render(
        <RouterWrapper initialEntries={['/contacts']}>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      const contactsLink = screen.getByText('Contacts');
      expect(contactsLink.closest('button')).toHaveClass('active');
    });

    test('should handle nested routes correctly', () => {
      render(
        <RouterWrapper initialEntries={['/contacts/123']}>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      // Contacts should be active for nested contact routes
      const contactsLink = screen.getByText('Contacts');
      expect(contactsLink.closest('button')).toHaveClass('active');
    });
  });

  describe('Collapse/Expand Functionality', () => {
    test('should call onToggleCollapse when toggle button is clicked', async () => {
      const user = userEvent.setup();
      const onToggleCollapse = jest.fn();
      
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} onToggleCollapse={onToggleCollapse} />
        </RouterWrapper>
      );
      
      const toggleButton = screen.getByRole('button', { name: /collapse sidebar/i });
      await user.click(toggleButton);
      
      expect(onToggleCollapse).toHaveBeenCalled();
    });

    test('should show correct toggle button text when collapsed', () => {
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} isCollapsed={true} />
        </RouterWrapper>
      );
      
      expect(screen.getByRole('button', { name: /expand sidebar/i })).toBeInTheDocument();
    });

    test('should show correct toggle button text when expanded', () => {
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} isCollapsed={false} />
        </RouterWrapper>
      );
      
      expect(screen.getByRole('button', { name: /collapse sidebar/i })).toBeInTheDocument();
    });

    test('should show tooltips for navigation items when collapsed', () => {
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} isCollapsed={true} />
        </RouterWrapper>
      );
      
      // Tooltips should be present for collapsed state
      expect(screen.getAllByRole('tooltip')).toHaveLength(8); // 8 navigation items
    });
  });

  describe('Keyboard Navigation', () => {
    test('should support keyboard navigation through menu items', async () => {
      const user = userEvent.setup();
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      const dashboardLink = screen.getByText('Dashboard');
      const contactsLink = screen.getByText('Contacts');
      
      // Tab to first item
      await user.tab();
      expect(dashboardLink.closest('button')).toHaveFocus();
      
      // Tab to next item
      await user.tab();
      expect(contactsLink.closest('button')).toHaveFocus();
    });

    test('should activate navigation item with Enter key', async () => {
      const user = userEvent.setup();
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      const contactsLink = screen.getByText('Contacts');
      await user.click(contactsLink.closest('button')!);
      await user.keyboard('{Enter}');
      
      expect(mockNavigate).toHaveBeenCalledWith('/contacts');
    });

    test('should activate navigation item with Space key', async () => {
      const user = userEvent.setup();
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      const contactsLink = screen.getByText('Contacts');
      await user.click(contactsLink.closest('button')!);
      await user.keyboard(' ');
      
      expect(mockNavigate).toHaveBeenCalledWith('/contacts');
    });
  });

  describe('Accessibility', () => {
    test('should have proper ARIA labels and roles', () => {
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      expect(screen.getByRole('navigation')).toBeInTheDocument();
      expect(screen.getByLabelText(/navigation/i)).toBeInTheDocument();
    });

    test('should have proper button roles for navigation items', () => {
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      const navigationButtons = screen.getAllByRole('button');
      expect(navigationButtons.length).toBeGreaterThan(8); // 8 nav items + toggle button
    });

    test('should have accessible names for all interactive elements', () => {
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      expect(screen.getByRole('button', { name: 'Dashboard' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Contacts' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Organizations' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /collapse sidebar/i })).toBeInTheDocument();
    });

    test('should support screen reader navigation', () => {
      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      const nav = screen.getByRole('navigation');
      expect(nav).toHaveAttribute('aria-label');
    });
  });

  describe('Responsive Behavior', () => {
    test('should handle mobile viewport correctly', () => {
      // Mock window.innerWidth for mobile
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 768,
      });

      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      // Sidebar should still render all navigation items
      expect(screen.getByText('Dashboard')).toBeInTheDocument();
      expect(screen.getByText('Contacts')).toBeInTheDocument();
    });

    test('should handle tablet viewport correctly', () => {
      // Mock window.innerWidth for tablet
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 1024,
      });

      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      expect(screen.getByText('Dashboard')).toBeInTheDocument();
      expect(screen.getByText('Contacts')).toBeInTheDocument();
    });
  });

  describe('Error Handling', () => {
    test('should handle missing translation gracefully', () => {
      // Mock translation to return undefined for some keys
      jest.doMock('../../../src/renderer/src/hooks/useTranslation', () => ({
        useTranslation: jest.fn(() => ({
          tNav: jest.fn((key: string) => key === 'missing' ? undefined : key),
          tCommon: jest.fn((key: string) => key),
        })),
      }));

      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      // Should still render without crashing
      expect(screen.getByRole('navigation')).toBeInTheDocument();
    });

    test('should handle navigation errors gracefully', async () => {
      const user = userEvent.setup();
      mockNavigate.mockImplementation(() => {
        throw new Error('Navigation failed');
      });

      render(
        <RouterWrapper>
          <Sidebar {...defaultProps} />
        </RouterWrapper>
      );
      
      const dashboardLink = screen.getByText('Dashboard');
      
      // Should not crash when navigation fails
      await expect(user.click(dashboardLink)).resolves.not.toThrow();
    });
  });
}); 