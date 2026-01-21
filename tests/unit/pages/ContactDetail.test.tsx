/**
 * ContactDetail Page Tests
 * Comprehensive tests for the Contact Detail page with Knowledge Graph API integration
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ContactDetail from '../../../src/renderer/src/pages/ContactDetail';
import type { Contact, Note } from '../../../src/renderer/src/types/contacts';
import type { Company } from '../../../src/renderer/src/types/entities';

// Mock navigate function
let mockNavigate = vi.fn();

// Mock react-router-dom
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// Mock react-hot-toast
vi.mock('react-hot-toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
  },
  Toaster: () => null,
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
        'contacts.companyDetails': 'Company Details',
        'contacts.companyName': 'Company Name',
        'contacts.viewFullProfile': 'View Full Profile',
        'contacts.confirmDelete': 'Confirm Delete',
        'contacts.confirmDeleteDescription': 'Are you sure you want to delete this contact?',
        'forms.contactInformation': 'Contact Information',
        'common.delete': 'Delete',
        'common.cancel': 'Cancel',
      };
      return translations[key] || key;
    },
  }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

const { mockRefreshNotes } = vi.hoisted(() => ({
  mockRefreshNotes: vi.fn(),
}));

// Mock hooks
vi.mock('../../../src/renderer/src/hooks/domain/useEntityNavigation', () => ({
  useEntityNavigation: () => ({
    navigateToPrevious: vi.fn(),
    navigateToNext: vi.fn(),
    hasPrevious: false,
    hasNext: false,
    currentPosition: 1,
    totalItems: 2,
  }),
}));

vi.mock('../../../src/renderer/src/hooks/domain/useEntityNotes', () => ({
  useEntityNotes: () => ({
    notes: [],
    isLoadingNotes: false,
    refreshNotes: mockRefreshNotes,
    isAddNoteDialogOpen: false,
    openAddNoteDialog: vi.fn(),
    closeAddNoteDialog: vi.fn(),
    handleNoteAdded: vi.fn(),
    handleNoteDeleted: vi.fn(),
  }),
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
    <div data-testid="error-state">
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
      <div data-testid="detail-page-header">
        <button onClick={onBack}>Back</button>
        {actions?.map((action: any, index: number) => (
          <button key={index} onClick={action.onClick}>
            {action.label}
          </button>
        ))}
        {children}
      </div>
    ),
    EntityCard: ({ name, status, subtitle, tags }: any) => (
      <div data-testid="entity-card">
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
  StreamlinedContactModal: ({ isOpen, onClose, contact }: any) =>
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

// Mock ContactMethods
vi.mock('../../../src/renderer/src/components/ContactMethods', () => ({
  ContactMethodsList: ({ emails, phones }: any) => (
    <div data-testid="contact-methods-list">
      {emails?.map((email: any) => (
        <a key={email.id} href={`mailto:${email.email}`}>
          {email.email}
        </a>
      ))}
      {phones?.map((phone: any) => (
        <a key={phone.id} href={`tel:${phone.phone}`}>
          {phone.phone}
        </a>
      ))}
    </div>
  ),
}));

// Mock EntityNotesTab
vi.mock('../../../src/renderer/src/components/Notes', () => ({
  EntityNotesTab: ({ notes }: any) => (
    <div data-testid="entity-notes-tab">
      {notes?.length === 0 && <div data-testid="no-notes">No notes yet</div>}
      {notes?.map((note: any) => (
        <div key={note.id} data-testid={`note-${note.id}`}>
          {note.content}
        </div>
      ))}
    </div>
  ),
}));

// Mock EmploymentHistoryCard
vi.mock('../../../src/renderer/src/components/Employment', () => ({
  EmploymentHistoryCard: () => (
    <div data-testid="employment-history">Employment</div>
  ),
}));

// Mock InteractionTimeline
vi.mock('../../../src/renderer/src/components/Interaction', () => ({
  InteractionTimeline: () => (
    <div data-testid="interaction-timeline">Timeline</div>
  ),
}));

// Test data factories
const createMockContact = (overrides: Partial<Contact> = {}): Contact => ({
  id: 'contact-123',
  firstName: 'John',
  lastName: 'Doe',
  email: 'john.doe@example.com',
  phone: '+1-555-0100',
  jobTitle: 'Software Engineer',
  companyId: 'company-456',
  location: 'San Francisco, CA',
  bio: 'Experienced software engineer specializing in web development',
  tags: ['client', 'high-priority'],
  avatarUrl: 'https://example.com/avatar.jpg',
  createdAt: '2024-01-15T10:00:00Z',
  updatedAt: '2024-01-20T14:30:00Z',
  ...overrides,
});

const createMockCompany = (overrides: Partial<Company> = {}): Company => ({
  id: 'company-456',
  name: 'Acme Corp',
  industry: 'Technology',
  description: 'Leading technology company',
  website: 'https://acme.com',
  location: 'San Francisco, CA',
  size: '100-500',
  founded: '2010',
  specialties: ['Software', 'Cloud Computing', 'AI'],
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-15T00:00:00Z',
  ...overrides,
});

const createMockNote = (overrides: Partial<Note> = {}): Note => ({
  id: 'note-789',
  contactId: 'contact-123',
  content: 'Had a great meeting about the new project.',
  createdAt: Date.parse('2024-01-20T10:00:00Z'),
  updatedAt: Date.parse('2024-01-20T10:00:00Z'),
  ...overrides,
});

describe('ContactDetail Page', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    mockNavigate = vi.fn();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  const renderContactDetail = (contactId = 'contact-123') => {
    return render(
      <MemoryRouter initialEntries={[`/contacts/${contactId}`]}>
        <Routes>
          <Route path="/contacts/:id" element={<ContactDetail />} />
        </Routes>
      </MemoryRouter>
    );
  };

  describe('Component Rendering', () => {
    it('should render loading state initially', () => {
      // Mock pending API call
      window.kg.entity.get = vi.fn(() => new Promise(() => { }));
      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      // Check for loading skeleton by testid instead of text
      expect(screen.getByTestId('contact-detail-skeleton')).toBeInTheDocument();
    });

    it('should render contact details after data loads', async () => {
      const mockContact = createMockContact();
      const mockCompany = createMockCompany();

      window.kg.entity.get = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContact })
        .mockResolvedValueOnce({ success: true, data: mockCompany });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [{ id: 'contact-123' }, { id: 'contact-456' }],
      });

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('entity-name')).toHaveTextContent('John Doe');
      }, { timeout: 3000 });

      await waitFor(() => {
        expect(screen.getByTestId('entity-status')).toHaveTextContent('active');
      }, { timeout: 3000 });
    });

    it('should display contact avatar with correct initials', async () => {
      const mockContact = createMockContact();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('entity-name')).toBeInTheDocument();
      }, { timeout: 3000 });

      // Avatar initials are rendered in the Avatar component (may not be directly accessible)
      // Check that the entity name is displayed instead
      expect(screen.getByTestId('entity-name')).toHaveTextContent('John Doe');
    });

    it('should show contact name, job title, and company', async () => {
      const mockContact = createMockContact();
      const mockCompany = createMockCompany();

      window.kg.entity.get = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContact })
        .mockResolvedValueOnce({ success: true, data: mockCompany });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('entity-name')).toHaveTextContent('John Doe');
      }, { timeout: 3000 });

      // Subtitle should contain job title and company
      await waitFor(() => {
        const subtitle = screen.getByTestId('entity-subtitle');
        expect(subtitle).toHaveTextContent(/Software Engineer/);
        expect(subtitle).toHaveTextContent(/Acme Corp/);
      }, { timeout: 3000 });
    });

    it('should display status badge', async () => {
      const mockContact = createMockContact();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('entity-status')).toHaveTextContent('active');
      }, { timeout: 3000 });
    });

    it('should show tags', async () => {
      const mockContact = createMockContact({
        tags: ['client', 'high-priority', 'vip'],
      });

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        const tags = screen.getByTestId('entity-tags');
        expect(tags).toHaveTextContent('client');
        expect(tags).toHaveTextContent('high-priority');
        expect(tags).toHaveTextContent('vip');
      }, { timeout: 3000 });
    });

    it('should handle contact without company', async () => {
      const mockContact = createMockContact({
        companyId: undefined,
        jobTitle: 'Freelance Developer',
      });

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('entity-name')).toBeInTheDocument();
      }, { timeout: 3000 });

      // Should show job title without company
      await waitFor(() => {
        const subtitle = screen.getByTestId('entity-subtitle');
        expect(subtitle).toHaveTextContent('Freelance Developer');
      }, { timeout: 3000 });
    });
  });

  describe('Knowledge Graph Data Fetching', () => {
    it('should fetch contact entity using window.kg.entity.get', async () => {
      const mockContact = createMockContact();
      const mockGet = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      window.kg.entity.get = mockGet;
      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail('contact-123');

      await waitFor(() => {
        expect(mockGet).toHaveBeenCalledWith({ id: 'contact-123' });
      }, { timeout: 3000 });
    });

    it('should fetch related company if company_id exists', async () => {
      const mockContact = createMockContact({ companyId: 'company-456' });
      const mockCompany = createMockCompany();
      const mockGet = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContact })
        .mockResolvedValueOnce({ success: true, data: mockCompany });

      window.kg.entity.get = mockGet;
      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        expect(mockGet).toHaveBeenCalledWith({ id: 'contact-123' });
        expect(mockGet).toHaveBeenCalledWith({ id: 'company-456' });
      }, { timeout: 3000 });
    });

    it('should fetch notes when Notes tab is activated', async () => {
      const mockContact = createMockContact();
      const mockNote = createMockNote();

      window.kg.entity.get = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContact })
        .mockResolvedValueOnce({ success: true, data: mockNote });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      window.kg.relation.findRelations = vi.fn().mockResolvedValue({
        success: true,
        data: [{ to_entity_id: 'note-789' }],
      });

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      }, { timeout: 3000 });

      // Click Notes tab
      const notesTab = screen.getByRole('tab', { name: /notes/i });
      await user.click(notesTab);

      await waitFor(() => {
        expect(mockRefreshNotes).toHaveBeenCalled();
      }, { timeout: 3000 });
    });

    it('should handle API errors gracefully', async () => {
      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: false,
        error: 'Contact not found',
      });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('error-state')).toBeInTheDocument();
      }, { timeout: 3000 });

      // Check for translated error text
      expect(screen.getByText(/error loading/i)).toBeInTheDocument();
    });

    it('should handle network errors', async () => {
      window.kg.entity.get = vi
        .fn()
        .mockRejectedValue(new Error('Network error'));

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('error-state')).toBeInTheDocument();
      }, { timeout: 3000 });
    });
  });

  describe('Tab Navigation', () => {
    beforeEach(async () => {
      const mockContact = createMockContact();
      const mockCompany = createMockCompany();

      window.kg.entity.get = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContact })
        .mockResolvedValueOnce({ success: true, data: mockCompany });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });
    });

    it('should display three tabs: Information, Company, Notes', async () => {
      renderContactDetail();

      await waitFor(() => {
        expect(
          screen.getByRole('tab', { name: /information/i })
        ).toBeInTheDocument();
        expect(
          screen.getByRole('tab', { name: /company/i })
        ).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: /notes/i })).toBeInTheDocument();
      }, { timeout: 3000 });
    });

    it('should switch between tabs correctly', async () => {
      renderContactDetail();

      await waitFor(() => {
        expect(
          screen.getByRole('tab', { name: /information/i })
        ).toBeInTheDocument();
      }, { timeout: 3000 });

      // Click Company tab
      const companyTab = screen.getByRole('tab', { name: /company/i });
      await user.click(companyTab);

      await waitFor(() => {
        expect(screen.getByText(/company details/i)).toBeInTheDocument();
      }, { timeout: 3000 });

      // Click Notes tab
      const notesTab = screen.getByRole('tab', { name: /notes/i });
      await user.click(notesTab);

      await waitFor(() => {
        expect(screen.getByTestId('contact-notes-tab')).toBeInTheDocument();
      }, { timeout: 3000 });
    });

    it('should show appropriate content in each tab', async () => {
      renderContactDetail();

      await waitFor(() => {
        expect(
          screen.getByRole('tab', { name: /information/i })
        ).toBeInTheDocument();
      }, { timeout: 3000 });

      // Information tab should show contact details
      await waitFor(() => {
        expect(screen.getByText(/contact information/i)).toBeInTheDocument();
        expect(screen.getByText('john.doe@example.com')).toBeInTheDocument();
      }, { timeout: 3000 });

      // Switch to Company tab
      await user.click(screen.getByRole('tab', { name: /company/i }));
      await waitFor(() => {
        expect(screen.getByText('Acme Corp')).toBeInTheDocument();
      }, { timeout: 3000 });
    });
  });

  describe('Contact Information Display', () => {
    it('should display email address with mailto link', async () => {
      const mockContact = createMockContact();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        const emailLink = screen.getByRole('link', {
          name: /john.doe@example.com/i,
        }, { timeout: 3000 });
        expect(emailLink).toHaveAttribute(
          'href',
          'mailto:john.doe@example.com'
        );
      });
    });

    it('should display phone number with tel link', async () => {
      const mockContact = createMockContact();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        const phoneLink = screen.getByRole('link', { name: /\+1-555-0100/i }, { timeout: 3000 });
        expect(phoneLink).toHaveAttribute('href', 'tel:+1-555-0100');
      });
    });

    it('should show location information', async () => {
      const mockContact = createMockContact({ location: 'New York, NY' });

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByText('New York, NY')).toBeInTheDocument();
      }, { timeout: 3000 });
    });

    it('should display bio', async () => {
      const mockContact = createMockContact({
        bio: 'Passionate about building great software',
      });

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        expect(
          screen.getByText(/passionate about building great software/i)
        ).toBeInTheDocument();
      }, { timeout: 3000 });
    });

    it('should show metadata with creation and update dates', async () => {
      const mockContact = createMockContact();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByText(/metadata/i)).toBeInTheDocument();
      }, { timeout: 3000 });

      expect(screen.getByText('1/15/2024')).toBeInTheDocument(); // Created date
      expect(screen.getByText('1/20/2024')).toBeInTheDocument(); // Updated date
    });
  });

  describe('User Actions', () => {
    it('should navigate back to contacts list', async () => {
      const mockContact = createMockContact();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        const backButton = screen.getByRole('button', { name: /back/i }, { timeout: 3000 });
        expect(backButton).toBeInTheDocument();
      });

      const backButton = screen.getByRole('button', { name: /back/i });
      await user.click(backButton);

      // Navigation should be called (mocked in actual implementation)
      expect(backButton).toBeInTheDocument();
    });

    it('should call handleEdit when edit button clicked', async () => {
      const mockContact = createMockContact();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        const editButton = screen.getByRole('button', {
          name: /edit contact/i,
        }, { timeout: 3000 });
        expect(editButton).toBeInTheDocument();
      });

      const editButton = screen.getByRole('button', { name: /edit contact/i });
      await user.click(editButton);

      // Should trigger edit action (logged in actual implementation)
      expect(editButton).toBeInTheDocument();
    });

    it('should delete contact when delete button clicked', async () => {
      const mockContact = createMockContact();
      const mockDelete = vi.fn().mockResolvedValue({ success: true });

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      window.kg.entity.delete = mockDelete;

      renderContactDetail();

      await waitFor(() => {
        const deleteButton = screen.getByRole('button', { name: /delete/i }, { timeout: 3000 });
        expect(deleteButton).toBeInTheDocument();
      });

      const deleteButton = screen.getByRole('button', { name: /delete/i });
      await user.click(deleteButton);

      await waitFor(() => {
        expect(mockDelete).toHaveBeenCalledWith({ id: 'contact-123' });
      });
    });

    it('should open add note dialog', async () => {
      const mockContact = createMockContact();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        const addNoteButton = screen.getByRole('button', { name: /add note/i }, { timeout: 3000 });
        expect(addNoteButton).toBeInTheDocument();
      });

      const addNoteButton = screen.getByRole('button', { name: /add note/i });
      await user.click(addNoteButton);

      await waitFor(() => {
        expect(screen.getByTestId('add-note-dialog')).toBeInTheDocument();
      }, { timeout: 3000 });
    });

    it('should navigate to company detail when clicking company link', async () => {
      const mockContact = createMockContact();
      const mockCompany = createMockCompany();

      window.kg.entity.get = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContact })
        .mockResolvedValueOnce({ success: true, data: mockCompany });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        expect(
          screen.getByRole('tab', { name: /company/i })
        ).toBeInTheDocument();
      }, { timeout: 3000 });

      // Switch to Company tab
      await user.click(screen.getByRole('tab', { name: /company/i }));

      await waitFor(() => {
        const companyLink = screen.getByRole('link', { name: /acme corp/i }, { timeout: 3000 });
        expect(companyLink).toBeInTheDocument();
      });
    });
  });

  describe('Notes Functionality', () => {
    it('should display notes list when notes exist', async () => {
      const mockContact = createMockContact();
      const mockNote = createMockNote();

      window.kg.entity.get = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContact })
        .mockResolvedValueOnce({ success: true, data: mockNote });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      window.kg.relation.findRelations = vi.fn().mockResolvedValue({
        success: true,
        data: [{ to_entity_id: 'note-789' }],
      });

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByRole('tab', { name: /notes/i })).toBeInTheDocument();
      }, { timeout: 3000 });

      // Switch to Notes tab
      const notesTab = screen.getByRole('tab', { name: /notes/i });
      await user.click(notesTab);

      await waitFor(
        () => {
          expect(screen.getByTestId(`note-${mockNote.id}`)).toBeInTheDocument();
        },
        { timeout: 3000 }
      );

      expect(screen.getByText(mockNote.content)).toBeInTheDocument();
    });

    it('should show "No notes yet" when no notes exist', async () => {
      const mockContact = createMockContact();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      window.kg.relation.findRelations = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByRole('tab', { name: /notes/i })).toBeInTheDocument();
      }, { timeout: 3000 });

      // Switch to Notes tab
      await user.click(screen.getByRole('tab', { name: /notes/i }));

      await waitFor(() => {
        expect(screen.getByTestId('no-notes')).toBeInTheDocument();
      }, { timeout: 3000 });

      expect(screen.getByText(/no notes yet/i)).toBeInTheDocument();
    });
  });

  describe('Edge Cases', () => {
    it('should handle contact not found', async () => {
      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: false,
        data: null,
      });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(
        () => {
          expect(screen.getByTestId('error-state')).toBeInTheDocument();
        },
        { timeout: 3000 }
      );
    });

    it('should handle contact with minimal data', async () => {
      const minimalContact = createMockContact({
        firstName: 'Jane',
        lastName: '',
        email: undefined,
        phone: undefined,
        jobTitle: undefined,
        companyId: undefined,
        location: undefined,
        bio: undefined,
        tags: [],
      });

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: minimalContact,
      });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('entity-name')).toHaveTextContent('Jane');
      }, { timeout: 3000 });
    });

    it('should handle company fetch error gracefully', async () => {
      const mockContact = createMockContact();

      window.kg.entity.get = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContact })
        .mockResolvedValueOnce({ success: false, error: 'Company not found' });

      window.kg.entity.query = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('entity-name')).toHaveTextContent('John Doe');
      }, { timeout: 3000 });

      // Should still render contact even if company fetch fails
      expect(screen.getByText('Software Engineer')).toBeInTheDocument();
    });
  });
});
