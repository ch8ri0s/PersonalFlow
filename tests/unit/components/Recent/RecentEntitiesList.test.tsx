import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { RecentEntitiesList } from '../../../../src/renderer/src/components/Recent/RecentEntitiesList';
import type { RecentEntity } from '../../../../src/renderer/src/hooks/domain/useRecentEntities';

// Mock react-router-dom's useNavigate
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// Mock i18n hook
vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    tMessages: (key: string) => {
      const translations: Record<string, string> = {
        noRecentActivity: 'No recent activity',
      };
      return translations[key] || key;
    },
    tAccessibility: (key: string) => {
      const translations: Record<string, string> = {
        recentActivity: 'Recent activity',
      };
      return translations[key] || key;
    },
  }),
}));

describe('RecentEntitiesList', () => {
  const mockEntities: RecentEntity[] = [
    {
      id: 'contact-1',
      name: 'John Doe',
      type: 'Contact',
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'company-1',
      name: 'Acme Corp',
      type: 'Company',
      updatedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(), // 1 hour ago
    },
    {
      id: 'contact-2',
      name: 'Jane Smith',
      type: 'Contact',
      updatedAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(), // Yesterday
    },
  ];

  const renderComponent = (
    entities: RecentEntity[] = mockEntities,
    loading = false
  ) => {
    return render(
      <BrowserRouter>
        <RecentEntitiesList entities={entities} loading={loading} />
      </BrowserRouter>
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  describe('rendering', () => {
    it('renders the list with correct testid', () => {
      renderComponent();
      expect(screen.getByTestId('recent-entities-list')).toBeInTheDocument();
    });

    it('renders all entities', () => {
      renderComponent();
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Acme Corp')).toBeInTheDocument();
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    });

    it('renders entity type icons', () => {
      renderComponent();
      // Each entity has an icon, we check by aria-label on the icons
      const contactIcons = screen.getAllByLabelText('Contact');
      const companyIcons = screen.getAllByLabelText('Company');

      expect(contactIcons).toHaveLength(2); // John Doe and Jane Smith
      expect(companyIcons).toHaveLength(1); // Acme Corp
    });

    it('renders relative time for each entity', () => {
      renderComponent();
      // The exact time strings will depend on when the test runs,
      // but we can check that something is rendered in the time area
      expect(screen.getByText('Just now')).toBeInTheDocument();
      expect(screen.getByText('1 hour ago')).toBeInTheDocument();
      expect(screen.getByText('Yesterday')).toBeInTheDocument();
    });

    it('renders empty state when entities array is empty', () => {
      renderComponent([]);
      expect(screen.getByText('No recent activity')).toBeInTheDocument();
    });

    it('does not render empty state when loading is true with empty entities', () => {
      renderComponent([], true);
      // When loading with empty entities, we still show the list (could show skeleton)
      // Currently just shows empty list, but empty state is hidden
      expect(screen.queryByText('No recent activity')).not.toBeInTheDocument();
    });
  });

  describe('navigation', () => {
    it('navigates to contact profile when contact is clicked', () => {
      renderComponent();

      const johnDoeItem = screen.getByTestId('recent-entity-contact-1');
      fireEvent.click(johnDoeItem);

      expect(mockNavigate).toHaveBeenCalledWith('/contacts/contact-1');
    });

    it('navigates to company profile when company is clicked', () => {
      renderComponent();

      const acmeCorpItem = screen.getByTestId('recent-entity-company-1');
      fireEvent.click(acmeCorpItem);

      expect(mockNavigate).toHaveBeenCalledWith('/companies/company-1');
    });

    it('navigates on Enter key press', () => {
      renderComponent();

      const johnDoeItem = screen.getByTestId('recent-entity-contact-1');
      fireEvent.keyDown(johnDoeItem, { key: 'Enter' });

      expect(mockNavigate).toHaveBeenCalledWith('/contacts/contact-1');
    });

    it('navigates on Space key press', () => {
      renderComponent();

      const acmeCorpItem = screen.getByTestId('recent-entity-company-1');
      fireEvent.keyDown(acmeCorpItem, { key: ' ' });

      expect(mockNavigate).toHaveBeenCalledWith('/companies/company-1');
    });

    it('does not navigate on other key presses', () => {
      renderComponent();

      const johnDoeItem = screen.getByTestId('recent-entity-contact-1');
      fireEvent.keyDown(johnDoeItem, { key: 'Tab' });

      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  describe('accessibility', () => {
    it('has role="list" on the ul element', () => {
      renderComponent();
      const list = screen.getByRole('list', { name: 'Recent activity' });
      expect(list).toBeInTheDocument();
    });

    it('has role="button" on list items', () => {
      renderComponent();
      const buttons = screen.getAllByRole('button');
      expect(buttons.length).toBeGreaterThan(0);
    });

    it('list items are focusable with tabIndex', () => {
      renderComponent();
      const johnDoeItem = screen.getByTestId('recent-entity-contact-1');
      expect(johnDoeItem).toHaveAttribute('tabindex', '0');
    });
  });

  describe('custom testid', () => {
    it('accepts custom data-testid prop', () => {
      render(
        <BrowserRouter>
          <RecentEntitiesList
            entities={mockEntities}
            data-testid="custom-recent-list"
          />
        </BrowserRouter>
      );

      expect(screen.getByTestId('custom-recent-list')).toBeInTheDocument();
    });
  });
});
