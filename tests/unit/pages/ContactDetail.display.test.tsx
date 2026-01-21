/**
 * Contact Detail Page Display Validation Tests
 * Validates that contact detail data is properly displayed
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ContactDetail from '../../../src/renderer/src/pages/ContactDetail';
import {
  mockContactUI,
  mockContactWithMethodsUI,
  mockContactMinimalUI,
} from '../../fixtures/screenTestData';

// Mock window.kg API
const mockWindowKG = {
  entity: {
    get: vi.fn(),
    delete: vi.fn(),
  },
};

// Mock hooks
vi.mock('../../../src/renderer/src/hooks/domain/useEntityNavigation', () => ({
  useEntityNavigation: () => ({
    navigateToPrevious: vi.fn(),
    navigateToNext: vi.fn(),
    hasPrevious: false,
    hasNext: false,
  }),
}));

vi.mock('../../../src/renderer/src/hooks/domain/useEntityNotes', () => ({
  useEntityNotes: () => ({
    notes: [],
    isLoadingNotes: false,
    refreshNotes: vi.fn(),
    isAddNoteDialogOpen: false,
    openAddNoteDialog: vi.fn(),
    closeAddNoteDialog: vi.fn(),
    handleNoteAdded: vi.fn(),
    handleNoteDeleted: vi.fn(),
  }),
}));

// Mock i18next
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        'contacts.backToContacts': 'Back to Contacts',
        'contacts.addNote': 'Add Note',
        'contacts.addTag': 'Add Tag',
        'contacts.editContact': 'Edit Contact',
        'contacts.information': 'Information',
        'contacts.company': 'Company',
        'contacts.notes': 'Notes',
        'contacts.unnamedContact': 'Unnamed Contact',
        'contacts.notFound': 'Contact not found',
        'contacts.errorLoadingDetails': 'Error loading contact details',
        'contacts.errorOccurred': 'An error occurred',
        'contacts.position': 'Position',
        'forms.contactInformation': 'Contact Information',
        'common.delete': 'Delete',
      };
      return translations[key] || key;
    },
  }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

// Mock ErrorBoundary
vi.mock('../../../src/renderer/src/components/ErrorBoundary', () => ({
  ErrorBoundary: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

// Mock ErrorState
vi.mock('../../../src/renderer/src/components/ErrorState', () => ({
  ErrorState: ({ title, message, onRetry, onBack }: any) => (
    <div data-testid="contact-detail-error-state">
      <div>{title}</div>
      <div>{message}</div>
      <button onClick={onRetry}>Retry</button>
      <button onClick={onBack}>Back</button>
    </div>
  ),
}));

// Mock DetailPageHeader
vi.mock(
  '../../../src/renderer/src/components/DetailPage/DetailPageHeader',
  () => ({
    DetailPageHeader: ({ children, onBack, actions }: any) => (
      <div data-testid="contact-detail-header">
        <button onClick={onBack}>Back</button>
        {actions?.map((action: any, index: number) => (
          <button key={index} onClick={action.onClick} data-testid={action['data-testid']}>
            {action.label}
          </button>
        ))}
        {children}
      </div>
    ),
    EntityCard: ({ name, status, subtitle, tags }: any) => (
      <div data-testid="contact-entity-card">
        <div data-testid="entity-name">{name}</div>
        <div data-testid="entity-status">{status}</div>
        {subtitle && <div data-testid="entity-subtitle">{subtitle}</div>}
        {tags && (
          <div data-testid="entity-tags">
            {tags.map((tag: string, i: number) => (
              <span key={i}>{tag}</span>
            ))}
          </div>
        )}
      </div>
    ),
  })
);

// Mock StreamlinedContactModal
vi.mock('../../../src/renderer/src/components/contact/StreamlinedContactModal', () => ({
  StreamlinedContactModal: ({ isOpen, onClose }: any) =>
    isOpen ? (
      <div data-testid="streamlined-contact-modal">
        <button onClick={onClose}>Close</button>
      </div>
    ) : null,
}));

// Mock ContactDetailSkeleton
vi.mock('../../../src/renderer/src/components/ui/ContactDetailSkeleton', () => ({
  ContactDetailSkeleton: () => (
    <div data-testid="contact-detail-skeleton" className="animate-pulse">
      Loading...
    </div>
  ),
}));

// Mock EmptyState
vi.mock('../../../src/renderer/src/components/ui/EmptyState', () => ({
  EmptyState: ({ title, description }: any) => (
    <div data-testid="empty-state">
      <div>{title}</div>
      <div>{description}</div>
    </div>
  ),
}));

// Mock sub-components
vi.mock('../../../src/renderer/src/components/ContactMethods', () => ({
  ContactMethodsList: () => <div data-testid="contact-methods-list">Contact Methods</div>,
}));

vi.mock('../../../src/renderer/src/components/Notes', () => ({
  EntityNotesTab: () => <div data-testid="entity-notes-tab">Notes</div>,
}));

vi.mock('../../../src/renderer/src/components/Employment', () => ({
  EmploymentHistoryCard: () => <div data-testid="employment-history">Employment</div>,
}));

vi.mock('../../../src/renderer/src/components/Interaction', () => ({
  InteractionTimeline: () => <div data-testid="interaction-timeline">Timeline</div>,
}));

describe('ContactDetail - Data Display Validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Setup window.kg mock
    (global.window as any).kg = mockWindowKG;
  });

  describe('Contact Name Display', () => {
    it('should display full contact name (firstName + lastName)', async () => {
      mockWindowKG.entity.get.mockResolvedValue({
        success: true,
        data: mockContactUI,
      });

      render(
        <MemoryRouter initialEntries={['/contacts/contact-001']}>
          <Routes>
            <Route path="/contacts/:id" element={<ContactDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });
    });

    it('should display "Unnamed Contact" when no name provided', async () => {
      const contactWithoutName = {
        ...mockContactMinimalUI,
        firstName: '',
        lastName: '',
      };

      mockWindowKG.entity.get.mockResolvedValue({
        success: true,
        data: contactWithoutName,
      });

      render(
        <MemoryRouter initialEntries={['/contacts/minimal']}>
          <Routes>
            <Route path="/contacts/:id" element={<ContactDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Unnamed Contact')).toBeInTheDocument();
      });
    });

    it('should display initials in avatar fallback', async () => {
      mockWindowKG.entity.get.mockResolvedValue({
        success: true,
        data: mockContactUI,
      });

      render(
        <MemoryRouter initialEntries={['/contacts/contact-001']}>
          <Routes>
            <Route path="/contacts/:id" element={<ContactDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        const fallback = screen.getByTestId('contact-avatar-fallback');
        expect(fallback).toHaveTextContent('JD'); // John Doe
      });
    });
  });

  describe('Job Title Display', () => {
    it('should display job title', async () => {
      mockWindowKG.entity.get.mockResolvedValue({
        success: true,
        data: mockContactUI,
      });

      render(
        <MemoryRouter initialEntries={['/contacts/contact-001']}>
          <Routes>
            <Route path="/contacts/:id" element={<ContactDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        const subtitle = screen.getByTestId('entity-subtitle');
        expect(subtitle).toHaveTextContent('Software Engineer');
      });
    });

    it('should display job title with company when both exist', async () => {
      const contactWithCompany = {
        ...mockContactUI,
        companyId: 'company-123',
      };

      mockWindowKG.entity.get.mockImplementation((params) => {
        if (params.id === 'contact-001') {
          return Promise.resolve({
            success: true,
            data: contactWithCompany,
          });
        }
        if (params.id === 'company-123') {
          return Promise.resolve({
            success: true,
            data: {
              id: 'company-123',
              name: 'Acme Corp',
              type: 'Company',
            },
          });
        }
        return Promise.resolve({ success: false });
      });

      render(
        <MemoryRouter initialEntries={['/contacts/contact-001']}>
          <Routes>
            <Route path="/contacts/:id" element={<ContactDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/Software Engineer/)).toBeInTheDocument();
        expect(screen.getByText(/Acme Corp/)).toBeInTheDocument();
      });
    });
  });

  describe('Contact Methods Display', () => {
    it('should display contact methods list', async () => {
      mockWindowKG.entity.get.mockResolvedValue({
        success: true,
        data: mockContactWithMethodsUI,
      });

      render(
        <MemoryRouter initialEntries={['/contacts/contact-002']}>
          <Routes>
            <Route path="/contacts/:id" element={<ContactDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('contact-methods-list')).toBeInTheDocument();
      });
    });
  });

  describe('Tags Display', () => {
    it('should display contact tags', async () => {
      mockWindowKG.entity.get.mockResolvedValue({
        success: true,
        data: mockContactUI,
      });

      render(
        <MemoryRouter initialEntries={['/contacts/contact-001']}>
          <Routes>
            <Route path="/contacts/:id" element={<ContactDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        // Tags are passed to EntityCard component
        const entityCard = screen.getByTestId('contact-entity-card');
        expect(entityCard).toBeInTheDocument();
      });
    });
  });

  describe('Loading State', () => {
    it('should display loading skeleton while fetching data', async () => {
      mockWindowKG.entity.get.mockImplementation(
        () =>
          new Promise((resolve) =>
            setTimeout(() => resolve({ success: true, data: mockContactUI }), 100)
          )
      );

      render(
        <MemoryRouter initialEntries={['/contacts/contact-001']}>
          <Routes>
            <Route path="/contacts/:id" element={<ContactDetail />} />
          </Routes>
        </MemoryRouter>
      );

      // Should show skeleton initially
      expect(document.querySelector('.animate-pulse')).toBeTruthy();

      // Wait for data to load
      await waitFor(
        () => {
          expect(screen.getByText('John Doe')).toBeInTheDocument();
        },
        { timeout: 200 }
      );
    });
  });

  describe('Error State', () => {
    it('should display error state when contact fetch fails', async () => {
      mockWindowKG.entity.get.mockRejectedValue(new Error('Failed to fetch'));

      render(
        <MemoryRouter initialEntries={['/contacts/contact-001']}>
          <Routes>
            <Route path="/contacts/:id" element={<ContactDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('contact-detail-error-state')).toBeInTheDocument();
      });
    });

    it('should display not found state when contact does not exist', async () => {
      mockWindowKG.entity.get.mockResolvedValue({
        success: false,
        data: null,
      });

      render(
        <MemoryRouter initialEntries={['/contacts/nonexistent']}>
          <Routes>
            <Route path="/contacts/:id" element={<ContactDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('contact-detail-not-found')).toBeInTheDocument();
        expect(screen.getByText('Contact not found')).toBeInTheDocument();
      });
    });
  });

  describe('Tabs Display', () => {
    it('should display all three tabs', async () => {
      mockWindowKG.entity.get.mockResolvedValue({
        success: true,
        data: mockContactUI,
      });

      render(
        <MemoryRouter initialEntries={['/contacts/contact-001']}>
          <Routes>
            <Route path="/contacts/:id" element={<ContactDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('contact-tab-information')).toBeInTheDocument();
        expect(screen.getByTestId('contact-tab-company')).toBeInTheDocument();
        expect(screen.getByTestId('contact-tab-notes')).toBeInTheDocument();
      });
    });

    it('should display information tab by default', async () => {
      mockWindowKG.entity.get.mockResolvedValue({
        success: true,
        data: mockContactUI,
      });

      render(
        <MemoryRouter initialEntries={['/contacts/contact-001']}>
          <Routes>
            <Route path="/contacts/:id" element={<ContactDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        const infoTab = screen.getByTestId('contact-tab-information');
        expect(infoTab).toHaveAttribute('data-state', 'active');
      });
    });
  });

  describe('Action Buttons Display', () => {
    it('should display all action buttons', async () => {
      mockWindowKG.entity.get.mockResolvedValue({
        success: true,
        data: mockContactUI,
      });

      render(
        <MemoryRouter initialEntries={['/contacts/contact-001']}>
          <Routes>
            <Route path="/contacts/:id" element={<ContactDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('contact-add-note-button')).toBeInTheDocument();
        expect(screen.getByTestId('contact-add-tag-button')).toBeInTheDocument();
        expect(screen.getByTestId('contact-edit-button')).toBeInTheDocument();
        expect(screen.getByTestId('contact-delete-button')).toBeInTheDocument();
      });
    });
  });

  describe('Data Integrity', () => {
    it('should not display snake_case properties', async () => {
      mockWindowKG.entity.get.mockResolvedValue({
        success: true,
        data: mockContactUI,
      });

      const { container } = render(
        <MemoryRouter initialEntries={['/contacts/contact-001']}>
          <Routes>
            <Route path="/contacts/:id" element={<ContactDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        const html = container.innerHTML;

        // Verify no snake_case properties are displayed
        expect(html).not.toContain('first_name');
        expect(html).not.toContain('last_name');
        expect(html).not.toContain('job_title');
        expect(html).not.toContain('avatar_url');
        expect(html).not.toContain('company_id');
        expect(html).not.toContain('created_at');
      });
    });

    it('should handle contact with all camelCase properties', async () => {
      mockWindowKG.entity.get.mockResolvedValue({
        success: true,
        data: mockContactUI,
      });

      render(
        <MemoryRouter initialEntries={['/contacts/contact-001']}>
          <Routes>
            <Route path="/contacts/:id" element={<ContactDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        // Verify camelCase data is displayed
        expect(screen.getByText('John Doe')).toBeInTheDocument(); // firstName + lastName
        expect(screen.getByText('Software Engineer')).toBeInTheDocument(); // jobTitle
      });
    });
  });

  describe('Page Structure', () => {
    it('should render page with correct structure', async () => {
      mockWindowKG.entity.get.mockResolvedValue({
        success: true,
        data: mockContactUI,
      });

      render(
        <MemoryRouter initialEntries={['/contacts/contact-001']}>
          <Routes>
            <Route path="/contacts/:id" element={<ContactDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('contact-detail-page')).toBeInTheDocument();
        expect(screen.getByTestId('contact-detail-header')).toBeInTheDocument();
        expect(screen.getByTestId('contact-detail-content')).toBeInTheDocument();
        expect(screen.getByTestId('contact-detail-tabs')).toBeInTheDocument();
      });
    });
  });
});
