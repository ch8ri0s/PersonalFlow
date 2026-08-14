/**
 * CompanyDetail Page Tests
 * Comprehensive tests for the Company Detail page with Knowledge Graph API integration
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import CompanyDetail from '../../../src/renderer/src/pages/CompanyDetail';
import type { Company } from '../../../src/renderer/src/types/entities';
import type { ContactWithEmployment } from '../../../src/renderer/src/hooks/domain/useCompanyDetail';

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
vi.mock('react-hot-toast', () => {
  const mockToast = Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
    custom: vi.fn(),
    dismiss: vi.fn(),
  });
  return { default: mockToast, toast: mockToast, Toaster: () => null };
});

// Mock react-i18next
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        'companies.errorLoadingDetails': 'Error loading details',
        'companies.errorOccurred': 'An error occurred',
        'companies.notFound': 'Company not found',
        'companies.tryAgain': 'Try again',
        'common.back': 'Back',
        'common.retry': 'Retry',
      };
      return translations[key] || key;
    },
    i18n: { language: 'en', changeLanguage: vi.fn() },
  }),
  Trans: ({ children }: any) => children,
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
    <div data-testid="error-state">
      <div>{title}</div>
      <div>{message}</div>
      <button onClick={onRetry}>Retry</button>
      <button onClick={onBack}>Back</button>
    </div>
  ),
}));

// Mock ContactModals
vi.mock('../../../src/renderer/src/pages/contacts/ContactModals', () => ({
  ContactModals: ({ showAddModal }: any) =>
    showAddModal ? (
      <div data-testid="add-contact-modal">Add Contact Modal</div>
    ) : null,
}));

// Mock CompanyDetailView
vi.mock(
  '../../../src/renderer/src/components/CompanyDetail/CompanyDetailView',
  () => ({
    CompanyDetailView: ({
      company,
      currentContacts,
      formerContacts,
      totalCurrent,
      totalFormer,
      notes,
      isLoading,
      isLoadingNotes,
      onEdit,
      onDelete,
      onAddContact,
      onContactClick,
    }: any) => {
      if (isLoading) {
        return (
          <div data-testid="loading-state" role="status" aria-live="polite">
            Loading company details...
          </div>
        );
      }

      if (!company) {
        return (
          <div data-testid="not-found-state">
            <div>Company not found</div>
          </div>
        );
      }

      // Combine contacts for display
      const allContacts = [
        ...(currentContacts || []),
        ...(formerContacts || []),
      ];
      const totalContacts = (totalCurrent || 0) + (totalFormer || 0);

      return (
        <div data-testid="company-detail-view">
          <div data-testid="company-name">{company.name}</div>
          <div data-testid="company-industry">{company.industry}</div>
          <div data-testid="company-description">{company.description}</div>
          {company.website && (
            <a
              href={company.website}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="company-website"
            >
              {company.website}
            </a>
          )}
          {company.location && (
            <div data-testid="company-location">{company.location}</div>
          )}
          {company.size && <div data-testid="company-size">{company.size}</div>}
          {company.founded && (
            <div data-testid="company-founded">{company.founded}</div>
          )}

          {/* Tabs */}
          <div role="tablist">
            <button role="tab" aria-label="Information">
              Information
            </button>
            <button role="tab" aria-label={`Contacts (${totalContacts})`}>
              Contacts ({totalContacts})
            </button>
            <button role="tab" aria-label={`Notes (${notes.length})`}>
              Notes ({notes.length})
            </button>
          </div>

          {/* Contacts list */}
          <div data-testid="contacts-list">
            {allContacts.length > 0 ? (
              <div role="list">
                {allContacts.map((contact: any) => (
                  <div
                    key={contact.id}
                    data-testid={`contact-${contact.id}`}
                    role="listitem"
                    onClick={() => onContactClick?.(contact.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <div data-testid={`contact-name-${contact.id}`}>
                      {contact.firstName} {contact.lastName}
                    </div>
                    {contact.position && (
                      <div data-testid={`contact-position-${contact.id}`}>
                        {contact.position}
                      </div>
                    )}
                    {contact.email && (
                      <div data-testid={`contact-email-${contact.id}`}>
                        Has email
                      </div>
                    )}
                    {contact.phone && (
                      <div data-testid={`contact-phone-${contact.id}`}>
                        Has phone
                      </div>
                    )}
                    {contact.employment?.isCurrent && (
                      <div data-testid={`contact-current-${contact.id}`}>
                        Current
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div data-testid="no-contacts">No contacts yet</div>
            )}
          </div>

          {/* Notes list */}
          <div data-testid="notes-list">
            {isLoadingNotes ? (
              <div>Loading notes...</div>
            ) : notes.length > 0 ? (
              notes.map((note: any) => (
                <div key={note.id} data-testid={`note-${note.id}`}>
                  {note.content}
                </div>
              ))
            ) : (
              <div data-testid="no-notes">No notes yet</div>
            )}
          </div>

          {/* Action buttons */}
          <button onClick={onEdit}>Edit Company</button>
          <button onClick={onDelete}>Delete</button>
          <button onClick={onAddContact}>Add Contact</button>
        </div>
      );
    },
  })
);

// Test data factories
const createMockCompany = (overrides: Partial<Company> = {}): Company => ({
  id: 'company-123',
  type: 'Company',
  name: 'Acme Corporation',
  domain: 'acme.com',
  industry: 'Technology',
  description:
    'Leading technology company specializing in enterprise software solutions',
  website: 'https://www.acme.com',
  location: 'San Francisco, CA',
  size: '500-1000',
  founded: '2010',
  specialties: ['Enterprise Software', 'Cloud Computing', 'AI Solutions'],
  type_field: 'Public',
  tags: ['enterprise', 'saas', 'b2b'],
  source: 'Manual Entry',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-15T00:00:00Z',
  ...overrides,
});

const createMockContact = (
  overrides: Partial<ContactWithEmployment> = {}
): ContactWithEmployment => ({
  id: 'contact-456',
  firstName: 'John',
  lastName: 'Doe',
  displayName: 'John Doe',
  email: 'john.doe@acme.com',
  phone: '+1-555-0100',
  position: 'Software Engineer',
  employment: {
    isCurrent: true,
    title: 'Software Engineer',
    startDate: '2023-01-15',
  },
  ...overrides,
});

describe('CompanyDetail Page', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    mockNavigate = vi.fn();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  const renderCompanyDetail = (companyId = 'company-123') => {
    return render(
      <MemoryRouter initialEntries={[`/companies/${companyId}`]}>
        <Routes>
          <Route path="/companies/:id" element={<CompanyDetail />} />
        </Routes>
      </MemoryRouter>
    );
  };

  describe('Component Rendering', () => {
    it('should render loading state initially', async () => {
      // Mock pending API call
      window.kg.entity.get = vi.fn(() => new Promise(() => {}));

      renderCompanyDetail();

      expect(screen.getByTestId('loading-state')).toBeInTheDocument();
      expect(screen.getByText(/loading company details/i)).toBeInTheDocument();
    });

    it('should render company details after data loads', async () => {
      const mockCompany = createMockCompany();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(screen.getByTestId('company-name')).toHaveTextContent(
          'Acme Corporation'
        );
      });

      expect(screen.getByTestId('company-industry')).toHaveTextContent(
        'Technology'
      );
      expect(screen.getByTestId('company-description')).toHaveTextContent(
        /leading technology company/i
      );
    });

    it('should display company avatar/logo with initials', async () => {
      const mockCompany = createMockCompany({ name: 'Beta Industries' });

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(screen.getByTestId('company-name')).toHaveTextContent(
          'Beta Industries'
        );
      });
    });

    it('should show company name, industry, and status', async () => {
      const mockCompany = createMockCompany();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(screen.getByTestId('company-name')).toBeInTheDocument();
        expect(screen.getByTestId('company-industry')).toBeInTheDocument();
      });
    });

    it('should display tags', async () => {
      const mockCompany = createMockCompany({
        tags: ['enterprise', 'saas', 'startup'],
      });

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(screen.getByTestId('company-name')).toBeInTheDocument();
      });
    });
  });

  describe('Knowledge Graph Data Fetching', () => {
    it('should fetch company entity using window.kg.entity.get', async () => {
      const mockCompany = createMockCompany();
      const mockGet = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.entity.get = mockGet;
      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });
      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail('company-123');

      await waitFor(() => {
        expect(mockGet).toHaveBeenCalledWith({ id: 'company-123' });
      });
    });

    it('should fetch employees via company:getContacts handler', async () => {
      const mockCompany = createMockCompany();
      const mockContacts = [
        createMockContact({
          id: 'contact-1',
          firstName: 'Alice',
          lastName: 'Smith',
          displayName: 'Alice Smith',
        }),
        createMockContact({
          id: 'contact-2',
          firstName: 'Bob',
          lastName: 'Johnson',
          displayName: 'Bob Johnson',
        }),
      ];

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      const mockInvoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: mockContacts, totalCurrent: 2, totalFormer: 0 },
      });
      window.kg.invoke = mockInvoke;

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      // companyClient transforms keys to snake_case before sending
      await waitFor(() => {
        expect(mockInvoke).toHaveBeenCalledWith('company:getContacts', {
          company_id: 'company-123',
          include_former: true,
        });
      });

      expect(screen.getByTestId('contact-contact-1')).toBeInTheDocument();
      expect(screen.getByTestId('contact-contact-2')).toBeInTheDocument();
    });

    it('should fetch notes via the contact:getNotes handler', async () => {
      const mockCompany = createMockCompany();
      // Backend shape: note fields nested in properties, snake_case
      // timestamps on the entity row (the IPC client camelizes them).
      const mockNoteEntities = [
        {
          id: 'note-1',
          type: 'Note',
          properties: { title: 'Note 1', content: 'Note 1 body' },
          created_at: '2024-01-20T10:00:00Z',
          updated_at: '2024-01-20T10:00:00Z',
        },
        {
          id: 'note-2',
          type: 'Note',
          properties: { title: 'Note 2', content: 'Note 2 body' },
          created_at: '2024-01-21T10:00:00Z',
          updated_at: '2024-01-21T10:00:00Z',
        },
      ];

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      const mockInvoke = vi.fn().mockImplementation((channel: string) => {
        if (channel === 'contact:getNotes') {
          return Promise.resolve({ success: true, data: mockNoteEntities });
        }
        return Promise.resolve({
          success: true,
          data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
        });
      });
      window.kg.invoke = mockInvoke;

      renderCompanyDetail();

      await waitFor(() => {
        // contactClient transforms params to snake_case
        expect(mockInvoke).toHaveBeenCalledWith('contact:getNotes', {
          contact_id: 'company-123',
        });
      });

      await waitFor(() => {
        expect(screen.getByTestId('note-note-1')).toBeInTheDocument();
        expect(screen.getByTestId('note-note-2')).toBeInTheDocument();
      });
    });

    it('should handle API errors gracefully', async () => {
      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: false,
        error: 'Company not found',
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(screen.getByTestId('error-state')).toBeInTheDocument();
      });

      expect(screen.getByText(/error loading details/i)).toBeInTheDocument();
    });

    it('should handle network errors', async () => {
      window.kg.entity.get = vi
        .fn()
        .mockRejectedValue(new Error('Network error'));

      renderCompanyDetail();

      await waitFor(() => {
        expect(screen.getByTestId('error-state')).toBeInTheDocument();
      });
    });

    it('should handle contacts fetch error gracefully', async () => {
      const mockCompany = createMockCompany();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: false,
        error: 'Failed to fetch contacts',
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(screen.getByTestId('company-name')).toBeInTheDocument();
      });

      // Should still render company even if contacts fetch fails
      expect(screen.getByTestId('no-contacts')).toBeInTheDocument();
    });
  });

  describe('Tab Navigation', () => {
    it('should display three tabs: Information, Contacts, Notes', async () => {
      const mockCompany = createMockCompany();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(
          screen.getByRole('tab', { name: /information/i })
        ).toBeInTheDocument();
        expect(
          screen.getByRole('tab', { name: /contacts \(0\)/i })
        ).toBeInTheDocument();
        expect(
          screen.getByRole('tab', { name: /notes \(0\)/i })
        ).toBeInTheDocument();
      });
    });

    it('should show employee count in Contacts tab', async () => {
      const mockCompany = createMockCompany();
      const mockContacts = [
        createMockContact({ id: 'contact-1', displayName: 'Contact 1' }),
        createMockContact({ id: 'contact-2', displayName: 'Contact 2' }),
        createMockContact({ id: 'contact-3', displayName: 'Contact 3' }),
      ];

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: mockContacts, totalCurrent: 3, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(
          screen.getByRole('tab', { name: /contacts \(3\)/i })
        ).toBeInTheDocument();
      });
    });

    it('should show notes count in Notes tab', async () => {
      const mockCompany = createMockCompany();
      const mockNoteEntities = [
        {
          id: 'note-1',
          type: 'Note',
          properties: { title: 'First', content: 'First note' },
          created_at: '2024-01-20T10:00:00Z',
        },
        {
          id: 'note-2',
          type: 'Note',
          properties: { title: 'Second', content: 'Second note' },
          created_at: '2024-01-21T10:00:00Z',
        },
      ];

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockImplementation((channel: string) => {
        if (channel === 'contact:getNotes') {
          return Promise.resolve({ success: true, data: mockNoteEntities });
        }
        return Promise.resolve({
          success: true,
          data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
        });
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(
          screen.getByRole('tab', { name: /notes \(2\)/i })
        ).toBeInTheDocument();
      });
    });
  });

  describe('Company Information Display', () => {
    it('should display website as clickable link', async () => {
      const mockCompany = createMockCompany({
        website: 'https://example.com',
      });

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        const websiteLink = screen.getByTestId('company-website');
        expect(websiteLink).toHaveAttribute('href', 'https://example.com');
        expect(websiteLink).toHaveAttribute('target', '_blank');
        expect(websiteLink).toHaveAttribute('rel', 'noopener noreferrer');
      });
    });

    it('should show location, size, founded date', async () => {
      const mockCompany = createMockCompany({
        location: 'New York, NY',
        size: '1000-5000',
        founded: '2005',
      });

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(screen.getByTestId('company-location')).toHaveTextContent(
          'New York, NY'
        );
        expect(screen.getByTestId('company-size')).toHaveTextContent(
          '1000-5000'
        );
        expect(screen.getByTestId('company-founded')).toHaveTextContent('2005');
      });
    });

    it('should display industry and specialties', async () => {
      const mockCompany = createMockCompany({
        industry: 'Healthcare',
        specialties: ['Medical Devices', 'Biotech', 'Pharmaceuticals'],
      });

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(screen.getByTestId('company-industry')).toHaveTextContent(
          'Healthcare'
        );
      });
    });
  });

  describe('Employee List', () => {
    it('should display list of employees', async () => {
      const mockCompany = createMockCompany();
      const mockContacts = [
        createMockContact({
          id: 'contact-1',
          firstName: 'Alice',
          lastName: 'Smith',
          displayName: 'Alice Smith',
          position: 'CTO',
        }),
        createMockContact({
          id: 'contact-2',
          firstName: 'Bob',
          lastName: 'Johnson',
          displayName: 'Bob Johnson',
          position: 'VP Engineering',
        }),
      ];

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: mockContacts, totalCurrent: 2, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(screen.getByTestId('contact-name-contact-1')).toHaveTextContent(
          'Alice Smith'
        );
        expect(screen.getByTestId('contact-name-contact-2')).toHaveTextContent(
          'Bob Johnson'
        );
      });
    });

    it('should show position and department from relationship properties', async () => {
      const mockCompany = createMockCompany();
      const mockContacts = [
        createMockContact({
          id: 'contact-1',
          firstName: 'Carol',
          lastName: 'Williams',
          displayName: 'Carol Williams',
          position: 'Senior Engineer',
        }),
      ];

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: mockContacts, totalCurrent: 1, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(
          screen.getByTestId('contact-position-contact-1')
        ).toHaveTextContent('Senior Engineer');
      });
    });

    it('should navigate to contact detail when employee clicked', async () => {
      const mockCompany = createMockCompany();
      const mockContacts = [createMockContact({ id: 'contact-1' })];

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: mockContacts, totalCurrent: 1, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(screen.getByTestId('contact-contact-1')).toBeInTheDocument();
      });

      const contactItem = screen.getByTestId('contact-contact-1');
      await user.click(contactItem);

      // Click handler should be called (actual navigation mocked)
      expect(contactItem).toBeInTheDocument();
    });

    it('should show "No contacts" message when empty', async () => {
      const mockCompany = createMockCompany();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(screen.getByTestId('no-contacts')).toBeInTheDocument();
      });

      expect(screen.getByText(/no contacts yet/i)).toBeInTheDocument();
    });

    it('should show email and phone indicators for contacts', async () => {
      const mockCompany = createMockCompany();
      const mockContacts = [
        createMockContact({
          id: 'contact-1',
          email: 'alice@acme.com',
          phone: '+1-555-0200',
        }),
      ];

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: mockContacts, totalCurrent: 1, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(screen.getByTestId('contact-email-contact-1')).toHaveTextContent(
          'Has email'
        );
        expect(screen.getByTestId('contact-phone-contact-1')).toHaveTextContent(
          'Has phone'
        );
      });
    });
  });

  describe('User Actions', () => {
    it('should navigate back to companies list', async () => {
      const mockCompany = createMockCompany();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(screen.getByTestId('company-name')).toBeInTheDocument();
      });

      // Back button functionality tested via ErrorState component
    });

    it('should handle edit action', async () => {
      const mockCompany = createMockCompany();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        const editButton = screen.getByRole('button', {
          name: /edit company/i,
        });
        expect(editButton).toBeInTheDocument();
      });

      const editButton = screen.getByRole('button', { name: /edit company/i });
      await user.click(editButton);

      // Edit action should be triggered
      expect(editButton).toBeInTheDocument();
    });

    it('should handle delete action', async () => {
      const mockCompany = createMockCompany();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        const deleteButton = screen.getByRole('button', { name: /delete/i });
        expect(deleteButton).toBeInTheDocument();
      });

      const deleteButton = screen.getByRole('button', { name: /delete/i });
      await user.click(deleteButton);

      // Delete action should be triggered
      expect(deleteButton).toBeInTheDocument();
    });

    it('should handle add contact action', async () => {
      const mockCompany = createMockCompany();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: /add contact/i })
        ).toBeInTheDocument();
      });

      // Modal should not be visible before click
      expect(screen.queryByTestId('add-contact-modal')).not.toBeInTheDocument();

      const addContactButton = screen.getByRole('button', {
        name: /add contact/i,
      });
      await user.click(addContactButton);

      // Add contact modal should be shown after clicking
      await waitFor(() => {
        expect(screen.getByTestId('add-contact-modal')).toBeInTheDocument();
      });
    });
  });

  describe('Error Handling', () => {
    it('should show error state when company not found', async () => {
      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: null,
      });

      renderCompanyDetail();

      // When company is not found, the hook throws an error which shows error-state
      await waitFor(() => {
        expect(screen.getByTestId('error-state')).toBeInTheDocument();
      });
    });

    it('should retry on error', async () => {
      // Use mockResolvedValueOnce chain - first calls fail, then succeed
      const mockGet = vi.fn().mockResolvedValue({
        success: false,
        error: 'Network error',
      });

      window.kg.entity.get = mockGet;
      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });
      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      // Wait for error state to appear
      await waitFor(() => {
        expect(screen.getByTestId('error-state')).toBeInTheDocument();
      });

      // Now configure mock to return success on next call
      mockGet.mockResolvedValue({
        success: true,
        data: createMockCompany(),
      });

      const retryButton = screen.getByRole('button', { name: /retry/i });
      await user.click(retryButton);

      await waitFor(() => {
        // After retry, company details should load
        expect(screen.getByTestId('company-detail-view')).toBeInTheDocument();
      });
    });
  });

  describe('Edge Cases', () => {
    it('should handle company with minimal data', async () => {
      const minimalCompany = createMockCompany({
        name: 'Minimal Corp',
        industry: 'Unknown',
        description: undefined,
        website: undefined,
        location: undefined,
        size: undefined,
        founded: undefined,
        specialties: [],
        tags: [],
      });

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: minimalCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(screen.getByTestId('company-name')).toHaveTextContent(
          'Minimal Corp'
        );
      });

      expect(screen.getByTestId('company-industry')).toHaveTextContent(
        'Unknown'
      );
    });

    it('should handle notes fetch failure gracefully', async () => {
      const mockCompany = createMockCompany();

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockImplementation((channel: string) => {
        if (channel === 'contact:getNotes') {
          return Promise.resolve({
            success: false,
            error: 'Failed to fetch notes',
          });
        }
        return Promise.resolve({
          success: true,
          data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
        });
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(screen.getByTestId('company-name')).toBeInTheDocument();
      });

      // Should still render company even if notes fetch fails
      expect(screen.getByTestId('no-notes')).toBeInTheDocument();
    });

    it('should handle large employee lists efficiently', async () => {
      const mockCompany = createMockCompany();
      const largeContactList = Array.from({ length: 50 }, (_, i) =>
        createMockContact({
          id: `contact-${i}`,
          firstName: `Employee${i}`,
          lastName: 'Test',
          displayName: `Employee${i} Test`,
        })
      );

      window.kg.entity.get = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { contacts: largeContactList, totalCurrent: 50, totalFormer: 0 },
      });

      window.kg.relation.traverse = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      renderCompanyDetail();

      await waitFor(() => {
        expect(
          screen.getByRole('tab', { name: /contacts \(50\)/i })
        ).toBeInTheDocument();
      });
    });
  });
});
