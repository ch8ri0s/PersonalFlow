/**
 * QuickAccessSection Component Tests
 *
 * Story 3.8: Recent and Frequent Navigation
 * - AC #1: Dashboard shows "Recent" and "Frequent" lists
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { QuickAccessSection } from '../../../../src/renderer/src/components/Dashboard/QuickAccessSection';

// Mock useNavigationHistory
let mockRecentEntries: any[] = [];
let mockFrequentEntries: any[] = [];
let mockIsLoading = false;

vi.mock(
  '../../../../src/renderer/src/hooks/domain/useNavigationHistory',
  () => ({
    useNavigationHistory: () => ({
      recentEntries: mockRecentEntries,
      frequentEntries: mockFrequentEntries,
      isLoading: mockIsLoading,
      error: null,
      refresh: vi.fn(),
    }),
  })
);

// Mock useNavigate
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// Mock react-i18next
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        'navigation.recent': 'Recent',
        'navigation.frequent': 'Frequent',
        'navigation.noRecentItems': 'No recent items',
        'navigation.noFrequentItems': 'No frequent items',
        'navigation.viewAll': 'View all',
      };
      return translations[key] || key;
    },
  }),
}));

// Wrapper with router context
const renderWithRouter = (ui: React.ReactElement) => {
  return render(<BrowserRouter>{ui}</BrowserRouter>);
};

describe('QuickAccessSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRecentEntries = [];
    mockFrequentEntries = [];
    mockIsLoading = false;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('rendering', () => {
    it('should render both Recent and Frequent tabs', () => {
      renderWithRouter(<QuickAccessSection />);

      expect(screen.getByRole('tab', { name: 'Recent' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Frequent' })).toBeInTheDocument();
    });

    it('should show loading state when loading', () => {
      mockIsLoading = true;

      renderWithRouter(<QuickAccessSection />);

      expect(screen.getByTestId('quick-access-loading')).toBeInTheDocument();
    });

    it('should show recent entries by default', () => {
      mockRecentEntries = [
        {
          entityId: 'contact-1',
          entityType: 'Contact',
          entityName: 'John Doe',
          lastVisited: '2026-02-08T12:00:00Z',
          visitCount: 5,
        },
      ];

      renderWithRouter(<QuickAccessSection />);

      expect(screen.getByText('John Doe')).toBeInTheDocument();
    });

    it('should show empty state when no recent entries', () => {
      mockRecentEntries = [];

      renderWithRouter(<QuickAccessSection />);

      expect(screen.getByText('No recent items')).toBeInTheDocument();
    });
  });

  describe('tab switching', () => {
    it('should switch to frequent tab when clicked', () => {
      mockRecentEntries = [
        {
          entityId: 'contact-1',
          entityType: 'Contact',
          entityName: 'Recent John',
          lastVisited: '2026-02-08T12:00:00Z',
          visitCount: 1,
        },
      ];
      mockFrequentEntries = [
        {
          entityId: 'contact-2',
          entityType: 'Contact',
          entityName: 'Frequent Jane',
          lastVisited: '2026-02-07T12:00:00Z',
          visitCount: 20,
        },
      ];

      renderWithRouter(<QuickAccessSection />);

      // Initially shows recent
      expect(screen.getByText('Recent John')).toBeInTheDocument();
      expect(screen.queryByText('Frequent Jane')).not.toBeInTheDocument();

      // Click frequent tab
      fireEvent.click(screen.getByRole('tab', { name: 'Frequent' }));

      // Now shows frequent
      expect(screen.queryByText('Recent John')).not.toBeInTheDocument();
      expect(screen.getByText('Frequent Jane')).toBeInTheDocument();
    });

    it('should show empty state for frequent when empty', () => {
      mockFrequentEntries = [];

      renderWithRouter(<QuickAccessSection />);

      // Switch to frequent tab
      fireEvent.click(screen.getByRole('tab', { name: 'Frequent' }));

      expect(screen.getByText('No frequent items')).toBeInTheDocument();
    });
  });

  describe('navigation', () => {
    it('should navigate to contact when clicking on contact entry', () => {
      mockRecentEntries = [
        {
          entityId: 'contact-123',
          entityType: 'Contact',
          entityName: 'John Doe',
          lastVisited: '2026-02-08T12:00:00Z',
          visitCount: 5,
        },
      ];

      renderWithRouter(<QuickAccessSection />);

      const entry = screen.getByTestId('quick-access-item-contact-123');
      fireEvent.click(entry);

      expect(mockNavigate).toHaveBeenCalledWith('/contacts/contact-123');
    });

    it('should navigate to company when clicking on company entry', () => {
      mockRecentEntries = [
        {
          entityId: 'company-456',
          entityType: 'Company',
          entityName: 'Acme Corp',
          lastVisited: '2026-02-08T12:00:00Z',
          visitCount: 10,
        },
      ];

      renderWithRouter(<QuickAccessSection />);

      const entry = screen.getByTestId('quick-access-item-company-456');
      fireEvent.click(entry);

      expect(mockNavigate).toHaveBeenCalledWith('/companies/company-456');
    });
  });

  describe('entry display', () => {
    it('should display avatar with initials', () => {
      mockRecentEntries = [
        {
          entityId: 'contact-1',
          entityType: 'Contact',
          entityName: 'John Doe',
          lastVisited: '2026-02-08T12:00:00Z',
          visitCount: 5,
        },
      ];

      renderWithRouter(<QuickAccessSection />);

      expect(screen.getByText('JD')).toBeInTheDocument();
    });

    it('should display entity type badge', () => {
      mockRecentEntries = [
        {
          entityId: 'contact-1',
          entityType: 'Contact',
          entityName: 'John Doe',
          lastVisited: '2026-02-08T12:00:00Z',
          visitCount: 5,
        },
      ];

      renderWithRouter(<QuickAccessSection />);

      expect(screen.getByText('Contact')).toBeInTheDocument();
    });
  });
});
