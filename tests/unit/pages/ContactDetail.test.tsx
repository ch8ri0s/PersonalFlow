/**
 * ContactDetail Page Tests
 * Tests for the Contact Detail page with Knowledge Graph API integration
 *
 * Uses contactClient.getDetail typed IPC client
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ContactDetail } from '../../../src/renderer/src/pages/ContactDetail';
import type { Contact } from '../../../src/renderer/src/types/contacts';
import type { Company } from '../../../src/renderer/src/types/entities';
import { useUIStore } from '../../../src/renderer/src/stores/uiStore';
import { logger } from '../../../src/renderer/src/utils/logger';
import { rememberLinkedInColumn } from '../../../src/renderer/src/components/ContactDetail/linkedin/linkedInColumnSession';

// Hoisted mock for contactClient
const { mockContactClientGetDetail, mockGapAnalysis, entityNotesOptions } =
  vi.hoisted(() => ({
    mockContactClientGetDetail: vi.fn(),
    mockGapAnalysis: vi.fn(),
    // Last options passed to useEntityNotes (its onInteractionChanged fires
    // after a note is added).
    entityNotesOptions: {
      current: null as null | { onInteractionChanged?: () => void },
    },
  }));

// Mock ipc/clients — contactClient.getDetail, plus the Story 49.3 gap analysis
vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  contactClient: {
    getDetail: mockContactClientGetDetail,
  },
  intelligenceDirectClient: {
    gapAnalysis: mockGapAnalysis,
  },
}));

// Story 11.2: the header strength chip has its own suite
// (RelationshipStrength.test.tsx); here it is a stub so this page test does not
// need the strength IPC client, and so the header wiring is asserted.
vi.mock('../../../src/renderer/src/components/RelationshipStrength', () => ({
  RelationshipStrengthChip: ({ contactId }: { contactId: string }) => (
    <div data-testid="strength-chip-stub" data-contact-id={contactId} />
  ),
}));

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
        'contacts.activity.tabLabel': 'Activity',
        'contacts.unnamedContact': 'Unnamed Contact',
        'contacts.notFound': 'Contact not found',
        'contacts.errorLoadingDetails': 'Error loading contact details',
        'contacts.errorOccurred': 'An error occurred',
        'contacts.position': 'Position',
        'contacts.companyDetails': 'Company Details',
        'contacts.companyName': 'Company Name',
        'contacts.viewFullProfile': 'View Full Profile',
        'contacts.confirmDelete': 'Confirm Delete',
        'contacts.confirmDeleteDescription':
          'Are you sure you want to delete this contact?',
        'contacts.deleteContact': 'Delete Contact',
        'contacts.noCompanyAssociated': 'No company associated',
        'contacts.noCompanyDescription':
          'This contact is not linked to any company',
        'contacts.linkToCompany': 'Link to Company',
        'forms.contactInformation': 'Contact Information',
        'companies.industry': 'Industry',
        'common.delete': 'Delete',
        'linkedinTab.column.open': 'Enrich',
        'linkedinTab.column.openLabel': 'Enrich from LinkedIn',
        'common.cancel': 'Cancel',
      };
      return translations[key] || key;
    },
  }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

// Hoisted mocks for hooks
const {
  mockRefreshNotes,
  mockOpenNoteDialog,
  mockCloseNoteDialog,
  mockHandleDeleteConfirm,
  mockUseContactDelete,
} = vi.hoisted(() => {
  // Create a stateful mock for useContactDelete
  let deleteDialogOpen = false;

  const useContactDeleteMock = vi.fn(() => ({
    deleteDialogOpen,
    handleDeleteDialogOpenChange: vi.fn((open: boolean) => {
      deleteDialogOpen = open;
    }),
    handleDeleteConfirm: vi.fn(),
    isDeleting: false,
    isLoadingCascadeImpact: false,
    cascadeImpact: null,
  }));

  // Add reset method for tests
  (useContactDeleteMock as any).resetState = () => {
    deleteDialogOpen = false;
  };

  return {
    mockRefreshNotes: vi.fn(),
    mockOpenNoteDialog: vi.fn(),
    mockCloseNoteDialog: vi.fn(),
    mockHandleDeleteConfirm: vi.fn(),
    mockUseContactDelete: useContactDeleteMock,
  };
});

// Mock hooks
vi.mock('../../../src/renderer/src/hooks', () => ({
  useEntityNavigation: () => ({
    navigateToPrevious: vi.fn(),
    navigateToNext: vi.fn(),
    hasPrevious: false,
    hasNext: false,
    currentPosition: 1,
    totalItems: 2,
  }),
  useEntityNotes: (options: { onInteractionChanged?: () => void }) => {
    entityNotesOptions.current = options;
    return {
      notes: [],
      isLoadingNotes: false,
      refreshNotes: mockRefreshNotes,
      isNoteDialogOpen: false,
      editingNote: null,
      openNoteDialog: mockOpenNoteDialog,
      openEditNoteDialog: vi.fn(),
      closeNoteDialog: mockCloseNoteDialog,
      handleNoteAdded: vi.fn(),
      handleNoteDeleted: vi.fn(),
      handleNoteUpdated: vi.fn(),
    };
  },
  useContactInlineEdit: () => ({
    updateField: vi.fn().mockResolvedValue(undefined),
    undo: vi.fn().mockResolvedValue(true),
    canUndo: vi.fn().mockReturnValue(false),
    getLastChange: vi.fn().mockReturnValue(null),
    clearUndoStack: vi.fn(),
  }),
  useContactUndoKeyboard: vi.fn(),
  useContactDelete: mockUseContactDelete,
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    loading: vi.fn(),
    promise: vi.fn(),
    successWithUndo: vi.fn(),
    dismiss: vi.fn(),
    dismissAll: vi.fn(),
  }),
  useTrackNavigation: () => ({
    trackVisit: vi.fn(),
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
  ErrorState: ({
    title,
    message,
    onRetry,
    onBack,
  }: {
    title: string;
    message: string;
    onRetry: () => void;
    onBack: () => void;
  }) => (
    <div data-testid="error-state">
      <div>{title}</div>
      <div>{message}</div>
      <button onClick={onRetry}>Retry</button>
      <button onClick={onBack}>Back</button>
    </div>
  ),
}));

// Mock ContactModal
vi.mock('../../../src/renderer/src/components/ContactModal', () => ({
  ContactModal: ({
    open,
    onOpenChange,
    focusField,
  }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    focusField?: string;
  }) =>
    open ? (
      <div data-testid="contact-modal" data-focus-field={focusField ?? ''}>
        <button onClick={() => onOpenChange(false)}>Close</button>
      </div>
    ) : null,
}));

// Mock LinkCompanyDialog (Story 49.3: one page-level instance)
vi.mock(
  '../../../src/renderer/src/components/ContactDetail/LinkCompanyDialog',
  () => ({
    LinkCompanyDialog: ({
      open,
      onLinked,
      onCloseAutoFocus,
    }: {
      open: boolean;
      onLinked: () => Promise<void>;
      onCloseAutoFocus?: (event: Event) => void;
    }) => (
      <div data-testid="link-company-dialog-host">
        {open && (
          <button data-testid="mock-link-company-linked" onClick={onLinked}>
            Linked
          </button>
        )}
        {/* Story 49.3: stands in for Radix's close auto-focus event. */}
        <button
          data-testid="mock-link-company-close-focus"
          onClick={() =>
            onCloseAutoFocus?.(new Event('focusOutside', { cancelable: true }))
          }
        >
          close focus
        </button>
      </div>
    ),
  })
);

// Mock ContactDetailSkeleton
vi.mock(
  '../../../src/renderer/src/components/ui/ContactDetailSkeleton',
  () => ({
    ContactDetailSkeleton: () => (
      <div data-testid="contact-detail-skeleton" className="animate-pulse">
        Loading...
      </div>
    ),
  })
);

// Mock EmptyState
vi.mock('../../../src/renderer/src/components/ui/EmptyState', () => ({
  EmptyState: ({
    title,
    description,
  }: {
    title: string;
    description: string;
  }) => (
    <div data-testid="empty-state">
      <div>{title}</div>
      <div>{description}</div>
    </div>
  ),
}));

// Mock ContactInfoTab and CompanyTab
// ContactDetail page tabs. `ContactDetailTabs` imports these from their leaf
// modules (going through the barrel from inside its own directory would risk an
// import cycle), so the stubs are registered against both the barrel and each
// leaf path. Defined once via vi.hoisted -- vi.mock factories are hoisted above
// module scope and cannot close over ordinary consts.
const tabStubs = vi.hoisted(() => ({
  ContactInfoTab: ({ contact }: { contact: any }) => (
    <div data-testid="contact-info-tab">
      <div data-testid="contact-email">{contact.email}</div>
      <div data-testid="contact-phone">{contact.phone}</div>
      {contact.location && (
        <div data-testid="contact-location">{contact.location}</div>
      )}
      {contact.bio && <div data-testid="contact-bio">{contact.bio}</div>}
      {/* Stands in for the inline job-title field; a click enters edit mode. */}
      <div
        data-testid="contact-job-title-field"
        tabIndex={0}
        onClick={(e) => {
          e.currentTarget.dataset.editing = 'true';
        }}
      />
    </div>
  ),
  CompanyTab: ({ company }: { company: any }) => (
    <div data-testid="company-tab">
      {company ? (
        <>
          <h2>Company Details</h2>
          <div data-testid="company-name">{company.name}</div>
          {company.industry && (
            <div data-testid="company-industry">{company.industry}</div>
          )}
        </>
      ) : (
        <div data-testid="no-company">No company associated</div>
      )}
    </div>
  ),
  // Story 87.5: the LinkedIn column (its body has its own suite).
  LinkedInColumn: ({
    contactId,
    contactLinkedInUrl,
    onUrlSaved,
    onContactRefreshed,
  }: {
    contactId: string;
    contactLinkedInUrl: string | null;
    onUrlSaved: (url: string) => void;
    onContactRefreshed: () => void;
  }) => (
    <aside
      id="linkedin-column"
      data-testid="linkedin-column"
      data-contact-id={contactId}
      data-linkedin-url={contactLinkedInUrl ?? 'null'}
    >
      <button
        data-testid="stub-column-url-saved"
        onClick={() => onUrlSaved('https://www.linkedin.com/in/saved')}
      />
      <button
        data-testid="stub-column-refreshed"
        onClick={() => onContactRefreshed()}
      />
    </aside>
  ),
}));

vi.mock('../../../src/renderer/src/components/ContactDetail', () => tabStubs);
vi.mock(
  '../../../src/renderer/src/components/ContactDetail/tabs/ContactInfoTab',
  () => ({
    ContactInfoTab: tabStubs.ContactInfoTab,
  })
);
vi.mock(
  '../../../src/renderer/src/components/ContactDetail/linkedin/LinkedInColumn',
  () => ({
    LINKEDIN_COLUMN_ID: 'linkedin-column',
    LinkedInColumn: tabStubs.LinkedInColumn,
  })
);
vi.mock(
  '../../../src/renderer/src/components/ContactDetail/CompanyTab',
  () => ({
    CompanyTab: tabStubs.CompanyTab,
  })
);

// Story 11-3: Activity tab stub; records the props it was handed.
vi.mock(
  '../../../src/renderer/src/components/ContactDetail/tabs/ContactActivityTab',
  () => ({
    ContactActivityTab: ({
      contactId,
      isActive,
      notes,
    }: {
      contactId: string;
      isActive: boolean;
      notes: Array<{ id: string }>;
    }) => (
      <div
        data-testid="contact-activity-stub"
        data-contact-id={contactId}
        data-active={String(isActive)}
        data-note-count={String(notes.length)}
      />
    ),
  })
);

// Mock EntityNotesTab
vi.mock('../../../src/renderer/src/components/Notes', () => ({
  EntityNotesTab: ({
    notes,
  }: {
    notes: Array<{ id: string; content: string }>;
  }) => (
    <div data-testid="entity-notes-tab">
      <button data-testid="entity-notes-add-button">Add note</button>
      {notes?.length === 0 && <div data-testid="no-notes">No notes yet</div>}
      {notes?.map((note) => (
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
    <div data-testid="employment-history">Employment History</div>
  ),
}));

// Mock ContactConnectionsSection (Story 3.6)
vi.mock('../../../src/renderer/src/components/Connections', () => ({
  ContactConnectionsSection: () => (
    <div data-testid="connections-section">Connections</div>
  ),
}));

// Mock NoteEditorDialog - this is controlled by isNoteDialogOpen from useEntityNotes
vi.mock('../../../src/renderer/src/components/CompanyDetail', () => ({
  NoteEditorDialog: ({
    open,
    onOpenChange,
    onCloseAutoFocus,
  }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onCloseAutoFocus?: (event: Event) => void;
  }) => (
    <>
      {open && (
        <div data-testid="note-editor-dialog">
          <button onClick={() => onOpenChange(false)}>Close Dialog</button>
        </div>
      )}
      {/* Story 49.3: stands in for Radix's close auto-focus event. */}
      <button
        data-testid="mock-note-close-autofocus"
        onClick={() =>
          onCloseAutoFocus?.(new Event('focusOutside', { cancelable: true }))
        }
      >
        close focus
      </button>
    </>
  ),
}));

// Mock DetailPageHeader and EntityCard
vi.mock(
  '../../../src/renderer/src/components/DetailPage/DetailPageHeader',
  () => ({
    DetailPageHeader: ({
      children,
      onBack,
      actions,
    }: {
      children: React.ReactNode;
      onBack: () => void;
      actions: Array<{
        label: string;
        onClick: () => void;
        'data-testid'?: string;
      }>;
    }) => (
      <div data-testid="detail-page-header">
        <button onClick={onBack} data-testid="back-button">
          Back
        </button>
        {actions?.map((action, index: number) => (
          <button
            key={index}
            onClick={action.onClick}
            data-testid={action['data-testid']}
          >
            {action.label}
          </button>
        ))}
        {children}
      </div>
    ),
    EntityCard: ({
      name,
      status,
      subtitle,
      tags,
    }: {
      name: string;
      status: string;
      subtitle?: React.ReactNode;
      tags?: string[];
    }) => (
      <div data-testid="entity-card">
        <div data-testid="entity-name">{name}</div>
        <div data-testid="entity-status">{status}</div>
        {subtitle && <div data-testid="entity-subtitle">{subtitle}</div>}
        {tags && tags.length > 0 && (
          <div data-testid="entity-tags">
            {tags.map((tag: string, i: number) => (
              <span key={i} data-testid={`tag-${tag}`}>
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
    ),
  })
);

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Test data factories
const createMockContact = (overrides: Partial<Contact> = {}): Contact => ({
  id: 'contact-123',
  firstName: 'John',
  lastName: 'Doe',
  email: 'john.doe@example.com',
  phone: '+1-555-0100',
  jobTitle: 'Software Engineer',
  location: 'San Francisco, CA',
  bio: 'Experienced software engineer',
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

const createMockEmployment = (company?: Company) => ({
  id: 'employment-1',
  position: 'Senior Software Engineer',
  startDate: '2022-01-01',
  isCurrent: true,
  company: company,
});

// Helper to create contact:getDetail response
const createGetDetailResponse = (
  contact: Contact,
  employment?: ReturnType<typeof createMockEmployment>[]
) => ({
  success: true,
  data: {
    contact,
    employment: employment || [],
  },
});

import {
  resetHiddenSourcesForTests as resetHiddenSourcesForListTests,
  setHiddenSourcesForTests as setHiddenSourcesForListTests,
} from '../../../src/renderer/src/hooks/app/useHiddenSources';

// Story 89.2 (AD-31): these tests pin today's behaviour, so they run with the
// hidden-sources list inactive; list-active tests switch it back on.
beforeEach(() => {
  setHiddenSourcesForListTests([]);
});
afterEach(() => {
  resetHiddenSourcesForListTests();
});

describe('ContactDetail Page', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    mockNavigate = vi.fn();
    vi.clearAllMocks();
    mockGapAnalysis.mockResolvedValue({ success: true, data: [] });
    // Reset delete hook mock to default state
    mockUseContactDelete.mockReturnValue({
      deleteDialogOpen: false,
      handleDeleteDialogOpenChange: vi.fn(),
      handleDeleteConfirm: vi.fn(),
      isDeleting: false,
      isLoadingCascadeImpact: false,
      cascadeImpact: null,
    });

    // Setup default window.kg mocks (still needed for non-migrated calls)
    window.kg = {
      contact: {
        updateTags: vi.fn(),
        getAvailableTags: vi.fn(),
      },
      entity: {
        delete: vi.fn().mockResolvedValue({ success: true }),
      },
    } as unknown as typeof window.kg;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  const renderContactDetail = (contactId = 'contact-123', search = '') => {
    return render(
      <MemoryRouter initialEntries={[`/contacts/${contactId}${search}`]}>
        <Routes>
          <Route path="/contacts/:id" element={<ContactDetail />} />
        </Routes>
      </MemoryRouter>
    );
  };

  describe('Loading State', () => {
    it('should render loading skeleton initially', () => {
      mockContactClientGetDetail.mockImplementation(
        () => new Promise(() => {})
      );

      renderContactDetail();

      expect(screen.getByTestId('contact-detail-skeleton')).toBeInTheDocument();
    });
  });

  describe('Data Fetching', () => {
    it('should fetch contact details using contactClient.getDetail', async () => {
      const mockContact = createMockContact();
      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(mockContact)
      );

      renderContactDetail('contact-123');

      await waitFor(() => {
        expect(mockContactClientGetDetail).toHaveBeenCalledWith({
          id: 'contact-123',
          includeEmployment: true,
          includeLastInteraction: true,
        });
      });
    });

    it('should display contact name after loading', async () => {
      const mockContact = createMockContact();
      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(mockContact)
      );

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('entity-name')).toHaveTextContent('John Doe');
      });
    });

    it('renders the relationship strength chip in the header for this contact (Story 11.2)', async () => {
      const mockContact = createMockContact();
      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(mockContact)
      );

      renderContactDetail();

      const chip = await screen.findByTestId('strength-chip-stub');
      expect(chip).toHaveAttribute('data-contact-id', mockContact.id);
    });

    it('should display contact with employment and company data', async () => {
      const mockContact = createMockContact();
      const mockCompany = createMockCompany();
      const mockEmployment = createMockEmployment(mockCompany);

      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(mockContact, [mockEmployment])
      );

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('entity-name')).toHaveTextContent('John Doe');
      });

      // Subtitle should show employment position and company
      await waitFor(() => {
        const subtitle = screen.getByTestId('entity-subtitle');
        expect(subtitle).toHaveTextContent(/Senior Software Engineer/);
        expect(subtitle).toHaveTextContent(/Acme Corp/);
      });
    });

    it('should handle contact without employment data', async () => {
      const mockContact = createMockContact({ jobTitle: 'Freelancer' });

      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(mockContact, [])
      );

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('entity-name')).toHaveTextContent('John Doe');
      });

      // Should fall back to contact.jobTitle
      await waitFor(() => {
        const subtitle = screen.getByTestId('entity-subtitle');
        expect(subtitle).toHaveTextContent('Freelancer');
      });
    });
  });

  describe('Error Handling', () => {
    it('should display error state when contact fetch fails', async () => {
      mockContactClientGetDetail.mockResolvedValue({
        success: false,
        error: 'Contact not found',
      });

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('error-state')).toBeInTheDocument();
      });
    });

    it('should display error state on network error', async () => {
      mockContactClientGetDetail.mockRejectedValue(new Error('Network error'));

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('error-state')).toBeInTheDocument();
      });
    });
  });

  describe('Tab Navigation', () => {
    beforeEach(() => {
      const mockContact = createMockContact();
      const mockCompany = createMockCompany();
      const mockEmployment = createMockEmployment(mockCompany);

      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(mockContact, [mockEmployment])
      );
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
      });
    });

    it('should show Information tab content by default', async () => {
      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('contact-info-tab')).toBeInTheDocument();
      });
    });

    it('should switch to Company tab when clicked', async () => {
      renderContactDetail();

      await waitFor(() => {
        expect(
          screen.getByRole('tab', { name: /company/i })
        ).toBeInTheDocument();
      });

      await user.click(screen.getByRole('tab', { name: /company/i }));

      await waitFor(() => {
        expect(screen.getByText('Company Details')).toBeInTheDocument();
      });
    });

    it('should switch to Notes tab and trigger refreshNotes', async () => {
      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByRole('tab', { name: /notes/i })).toBeInTheDocument();
      });

      await user.click(screen.getByRole('tab', { name: /notes/i }));

      await waitFor(() => {
        expect(mockRefreshNotes).toHaveBeenCalled();
      });
    });

    it('switches to the Activity tab, loading notes for note expansion (Story 11-3)', async () => {
      renderContactDetail();

      await user.click(await screen.findByRole('tab', { name: 'Activity' }));

      const stub = await screen.findByTestId('contact-activity-stub');
      expect(stub.dataset.active).toBe('true');
      expect(stub.dataset.contactId).toBe('contact-123');
      await waitFor(() => {
        expect(mockRefreshNotes).toHaveBeenCalled();
      });
    });

    it('opens on the Notes tab with ?tab=notes (Story 49.5 What to Fix deep link)', async () => {
      renderContactDetail('contact-123', '?tab=notes');

      await waitFor(() => {
        expect(screen.getByRole('tab', { name: /notes/i })).toHaveAttribute(
          'aria-selected',
          'true'
        );
      });
      expect(screen.queryByTestId('contact-info-tab')).not.toBeInTheDocument();
    });

    it('applies ?tab=notes on a later navigation too, while the page stays mounted', async () => {
      const { useNavigate: useRealNavigate } =
        await vi.importActual<typeof import('react-router-dom')>(
          'react-router-dom'
        );
      let go!: (to: string) => void;
      const Navigator = () => {
        const navigate = useRealNavigate();
        go = (to) => void navigate(to);
        return null;
      };
      render(
        <MemoryRouter initialEntries={['/contacts/contact-123']}>
          <Navigator />
          <Routes>
            <Route path="/contacts/:id" element={<ContactDetail />} />
          </Routes>
        </MemoryRouter>
      );
      await waitFor(() =>
        expect(screen.getByRole('tab', { name: /notes/i })).toHaveAttribute(
          'aria-selected',
          'false'
        )
      );

      act(() => go('/contacts/contact-456?tab=notes'));

      await waitFor(() =>
        expect(screen.getByRole('tab', { name: /notes/i })).toHaveAttribute(
          'aria-selected',
          'true'
        )
      );
    });
  });

  describe('LinkedIn column (Story 87.5)', () => {
    beforeEach(() => {
      rememberLinkedInColumn(false);
      useUIStore.setState({ enhancementSidebarOpen: false });
      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(createMockContact())
      );
    });

    afterEach(() => {
      rememberLinkedInColumn(false);
    });

    it('shows Information, Company, Notes, Activity and Tasks tabs — no LinkedIn tab', async () => {
      renderContactDetail();
      await screen.findByTestId('contact-tab-information');
      expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(
        expect.arrayContaining([
          expect.stringContaining('Information'),
          expect.stringContaining('Company'),
          expect.stringContaining('Notes'),
          expect.stringContaining('Activity'),
        ])
      );
      expect(screen.getByTestId('contact-tab-tasks')).toBeInTheDocument();
      expect(screen.getAllByRole('tab')).toHaveLength(5);
      expect(screen.queryByTestId('contact-tab-linkedin')).toBeNull();
    });

    it('Enrich opens the column beside the details and keeps it across tab switches', async () => {
      renderContactDetail();
      const enrich = await screen.findByTestId('contact-enrich-btn');
      expect(enrich).toHaveTextContent('Enrich');
      expect(screen.queryByTestId('linkedin-column')).toBeNull();

      await user.click(enrich);
      const column = screen.getByTestId('linkedin-column');
      expect(column).toHaveAttribute('data-contact-id', 'contact-123');
      // In the page's flow, after the details pane.
      const pane = screen.getByTestId('contact-detail-pane');
      expect(pane.nextElementSibling).toBe(column);
      expect(useUIStore.getState().enhancementSidebarOpen).toBe(true);

      await user.click(screen.getByRole('tab', { name: /company/i }));
      expect(screen.getByTestId('linkedin-column')).toBe(column);

      // Closing: logically closed at once (the stubbed column never ends its
      // width animation, which LinkedInColumn.test.tsx covers).
      await user.click(screen.getByTestId('contact-enrich-btn'));
      expect(useUIStore.getState().enhancementSidebarOpen).toBe(false);
    });

    const openColumn = async () => {
      const enrich = await screen.findByTestId('contact-enrich-btn');
      await user.click(enrich);
      return screen.getByTestId('linkedin-column');
    };

    it('passes linkedinUrl, falling back to the legacy linkedin field', async () => {
      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(
          createMockContact({
            linkedinUrl: 'https://www.linkedin.com/in/url',
            linkedin: 'https://www.linkedin.com/in/legacy',
          } as Partial<Contact>)
        )
      );
      const first = renderContactDetail();
      expect(await openColumn()).toHaveAttribute(
        'data-linkedin-url',
        'https://www.linkedin.com/in/url'
      );
      first.unmount();
      rememberLinkedInColumn(false);

      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(
          createMockContact({
            linkedin: 'https://www.linkedin.com/in/legacy',
          } as Partial<Contact>)
        )
      );
      const second = renderContactDetail();
      expect(await openColumn()).toHaveAttribute(
        'data-linkedin-url',
        'https://www.linkedin.com/in/legacy'
      );
      second.unmount();
      rememberLinkedInColumn(false);

      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(createMockContact())
      );
      renderContactDetail();
      expect(await openColumn()).toHaveAttribute('data-linkedin-url', 'null');
    });

    it('updates the contact after onUrlSaved (the column sees the new URL)', async () => {
      renderContactDetail();
      await openColumn();
      await user.click(screen.getByTestId('stub-column-url-saved'));
      expect(screen.getByTestId('linkedin-column')).toHaveAttribute(
        'data-linkedin-url',
        'https://www.linkedin.com/in/saved'
      );
    });

    it('refetches the contact on onContactRefreshed', async () => {
      renderContactDetail();
      await openColumn();
      const calls = mockContactClientGetDetail.mock.calls.length;
      await user.click(screen.getByTestId('stub-column-refreshed'));
      await waitFor(() =>
        expect(mockContactClientGetDetail.mock.calls.length).toBeGreaterThan(
          calls
        )
      );
    });

    // Story 89.2 (AD-31): with LinkedIn hidden there is no Enrich action and
    // the column never mounts, even when remembered in the session.
    it('offers no Enrich and never mounts the column while LinkedIn is hidden', async () => {
      setHiddenSourcesForListTests([
        'gmail',
        'linkedin',
        'calendar',
        'outlook',
      ]);
      rememberLinkedInColumn(true);
      renderContactDetail();

      await screen.findByTestId('contact-tab-information');
      expect(screen.queryByTestId('contact-enrich-btn')).toBeNull();
      expect(screen.queryByTestId('linkedin-column')).toBeNull();
      expect(useUIStore.getState().enhancementSidebarOpen).toBe(false);
    });

    it('reopens the remembered column while the list is inactive', async () => {
      rememberLinkedInColumn(true);
      renderContactDetail();

      expect(await screen.findByTestId('linkedin-column')).toBeInTheDocument();
      expect(screen.getByTestId('contact-enrich-btn')).toBeInTheDocument();
    });

    it('logs a warning, without throwing, when that refetch fails', async () => {
      renderContactDetail();
      await openColumn();
      mockContactClientGetDetail.mockRejectedValueOnce(new Error('offline'));
      await user.click(screen.getByTestId('stub-column-refreshed'));
      await waitFor(() =>
        expect(logger.warn).toHaveBeenCalledWith(
          'ContactDetail: refetch after LinkedIn diff failed',
          { error: 'offline' }
        )
      );
    });
  });

  describe('User Actions', () => {
    beforeEach(() => {
      const mockContact = createMockContact();
      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(mockContact)
      );
    });

    it('should navigate back when back button is clicked', async () => {
      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('back-button')).toBeInTheDocument();
      });

      await user.click(screen.getByTestId('back-button'));

      expect(mockNavigate).toHaveBeenCalledWith('/contacts');
    });

    it('should open edit modal when edit button is clicked', async () => {
      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('contact-edit-button')).toBeInTheDocument();
      });

      await user.click(screen.getByTestId('contact-edit-button'));

      await waitFor(() => {
        expect(screen.getByTestId('contact-modal')).toBeInTheDocument();
      });
    });

    it('should call openNoteDialog when add note button is clicked', async () => {
      renderContactDetail();

      await waitFor(() => {
        expect(
          screen.getByTestId('contact-add-note-button')
        ).toBeInTheDocument();
      });

      await user.click(screen.getByTestId('contact-add-note-button'));

      // Verify the hook's openNoteDialog function was called
      // The actual dialog rendering is controlled by the useEntityNotes hook's isNoteDialogOpen state
      expect(mockOpenNoteDialog).toHaveBeenCalled();
    });

    it('should call handleDeleteDialogOpenChange when delete button is clicked', async () => {
      // Track calls to handleDeleteDialogOpenChange
      const mockHandleDeleteDialogOpenChange = vi.fn();
      mockUseContactDelete.mockReturnValue({
        deleteDialogOpen: false,
        handleDeleteDialogOpenChange: mockHandleDeleteDialogOpenChange,
        handleDeleteConfirm: vi.fn(),
        isDeleting: false,
        isLoadingCascadeImpact: false,
        cascadeImpact: null,
      });

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('contact-delete-button')).toBeInTheDocument();
      });

      // Click delete button to open dialog
      await user.click(screen.getByTestId('contact-delete-button'));

      // Verify the hook's handleDeleteDialogOpenChange was called with true
      expect(mockHandleDeleteDialogOpenChange).toHaveBeenCalledWith(true);
    });

    it('should display delete dialog and call handleDeleteConfirm when confirmed', async () => {
      // Track calls to handleDeleteConfirm - must return a proper result to avoid unhandled rejection
      const mockHandleDeleteConfirm = vi.fn().mockResolvedValue({
        success: true,
        deletedAt: new Date().toISOString(),
        cascadeCounts: { relations: 0, observations: 0 },
      });
      mockUseContactDelete.mockReturnValue({
        deleteDialogOpen: true, // Dialog is open
        handleDeleteDialogOpenChange: vi.fn(),
        handleDeleteConfirm: mockHandleDeleteConfirm,
        handleRestore: vi.fn().mockResolvedValue({ success: true }),
        isDeleting: false,
        isLoadingCascadeImpact: false,
        cascadeImpact: null,
        cascadeImpactError: false,
        canUndo: false,
        undoTimeRemaining: 0,
      });

      renderContactDetail();

      // Wait for dialog to be shown (deleteDialogOpen is true)
      await waitFor(() => {
        expect(
          screen.getByTestId('contact-delete-confirm')
        ).toBeInTheDocument();
      });

      // Click confirm button
      await user.click(screen.getByTestId('contact-delete-confirm'));

      // Verify the hook's handleDeleteConfirm was called
      expect(mockHandleDeleteConfirm).toHaveBeenCalled();
    });
  });

  describe('Company Tab Content', () => {
    it('should display company information when company exists', async () => {
      const mockContact = createMockContact();
      const mockCompany = createMockCompany();
      const mockEmployment = createMockEmployment(mockCompany);

      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(mockContact, [mockEmployment])
      );

      renderContactDetail();

      await waitFor(() => {
        expect(
          screen.getByRole('tab', { name: /company/i })
        ).toBeInTheDocument();
      });

      await user.click(screen.getByRole('tab', { name: /company/i }));

      await waitFor(() => {
        expect(screen.getByText('Acme Corp')).toBeInTheDocument();
        expect(screen.getByText('Technology')).toBeInTheDocument();
      });
    });

    it('should display empty state when no company is associated', async () => {
      const mockContact = createMockContact();

      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(mockContact, [])
      );

      renderContactDetail();

      await waitFor(() => {
        expect(
          screen.getByRole('tab', { name: /company/i })
        ).toBeInTheDocument();
      });

      await user.click(screen.getByRole('tab', { name: /company/i }));

      await waitFor(() => {
        expect(screen.getByText('No company associated')).toBeInTheDocument();
      });
    });
  });

  describe('Contact Display Variations', () => {
    it('should display tags when present', async () => {
      const mockContact = createMockContact({
        tags: ['vip', 'partner', 'lead'],
      });

      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(mockContact)
      );

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('tag-vip')).toBeInTheDocument();
        expect(screen.getByTestId('tag-partner')).toBeInTheDocument();
        expect(screen.getByTestId('tag-lead')).toBeInTheDocument();
      });
    });

    it('should handle contact with minimal data', async () => {
      const minimalContact = createMockContact({
        firstName: 'Jane',
        lastName: '',
        email: undefined,
        phone: undefined,
        jobTitle: undefined,
        location: undefined,
        bio: undefined,
        tags: [],
      });

      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(minimalContact)
      );

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('entity-name')).toHaveTextContent('Jane');
      });
    });

    it('should use displayName when available', async () => {
      const mockContact = createMockContact({
        displayName: 'Dr. John Smith',
        firstName: 'John',
        lastName: 'Doe',
      });

      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(mockContact)
      );

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('entity-name')).toHaveTextContent(
          'Dr. John Smith'
        );
      });
    });

    it('should fallback to email when no name is available', async () => {
      const mockContact = createMockContact({
        displayName: undefined,
        firstName: '',
        lastName: '',
        email: 'contact@example.com',
        emails: [{ email: 'primary@example.com', isPrimary: true }],
      });

      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(mockContact)
      );

      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByTestId('entity-name')).toHaveTextContent(
          'primary@example.com'
        );
      });
    });
  });

  // Story 49.3 — the Profile Gaps panel on the Information tab, its actions
  // opening the existing controls, and the single page-level LinkCompanyDialog.
  describe('Profile Gaps wiring', () => {
    const gap = (gapType: string, severity = 'medium') => ({
      entityId: 'contact-123',
      gapType,
      severity,
      description: 'backend english',
      recommendedAction: 'backend action',
      confidence: 1,
      daysSince: gapType === 'stale_interaction' ? 120 : null,
    });

    beforeEach(() => {
      mockContactClientGetDetail.mockResolvedValue(
        createGetDetailResponse(createMockContact())
      );
    });

    it('opens ContactModal focused on the email field for missing_email', async () => {
      mockGapAnalysis.mockResolvedValue({
        success: true,
        data: [gap('missing_email', 'high')],
      });
      renderContactDetail();

      await user.click(
        await screen.findByTestId('profile-gap-missing_email-action')
      );

      expect(screen.getByTestId('contact-modal')).toHaveAttribute(
        'data-focus-field',
        'email'
      );
      expect(mockGapAnalysis).toHaveBeenCalledWith({
        entityId: 'contact-123',
        includeDismissed: true,
      });
    });

    it('opens the edit modal unfocused from the header after a gap action closed', async () => {
      mockGapAnalysis.mockResolvedValue({
        success: true,
        data: [gap('missing_phone', 'low')],
      });
      renderContactDetail();

      await user.click(
        await screen.findByTestId('profile-gap-missing_phone-action')
      );
      await user.click(screen.getByText('Close'));
      await user.click(screen.getByTestId('contact-edit-button'));

      expect(screen.getByTestId('contact-modal')).toHaveAttribute(
        'data-focus-field',
        ''
      );
    });

    it('switches to the Notes tab and opens the add-note dialog for stale_interaction', async () => {
      mockGapAnalysis.mockResolvedValue({
        success: true,
        data: [gap('stale_interaction')],
      });
      renderContactDetail();

      await user.click(
        await screen.findByTestId('profile-gap-stale_interaction-action')
      );

      expect(mockOpenNoteDialog).toHaveBeenCalled();
      expect(await screen.findByTestId('entity-notes-tab')).toBeInTheDocument();
    });

    it('returns focus to the Notes "Add note" button when the stale-gap note dialog closes (D2)', async () => {
      mockGapAnalysis.mockResolvedValue({
        success: true,
        data: [gap('stale_interaction')],
      });
      renderContactDetail();

      await user.click(
        await screen.findByTestId('profile-gap-stale_interaction-action')
      );
      await screen.findByTestId('entity-notes-tab');
      act(() => {
        screen.getByTestId('mock-note-close-autofocus').click();
      });

      expect(screen.getByTestId('entity-notes-add-button')).toHaveFocus();
    });

    it.each([
      [
        'an empty job title and position',
        'enters edit mode',
        { jobTitle: '', position: undefined },
        'true',
      ],
      [
        'only a position set',
        'stays closed',
        { jobTitle: '', position: 'CTO' },
        undefined,
      ],
    ] as const)(
      'after the role gap links a company with %s, the job-title field %s',
      async (_label, _outcome, overrides, expected) => {
        mockContactClientGetDetail.mockResolvedValue(
          createGetDetailResponse(createMockContact({ ...overrides }))
        );
        mockGapAnalysis.mockResolvedValue({
          success: true,
          data: [gap('incomplete_role')],
        });
        renderContactDetail();

        await user.click(
          await screen.findByTestId('profile-gap-incomplete_role-action')
        );
        await user.click(screen.getByTestId('mock-link-company-linked'));
        await user.click(screen.getByTestId('mock-link-company-close-focus'));

        expect(
          screen.getByTestId('contact-job-title-field').dataset.editing
        ).toBe(expected);
      }
    );

    it('refetches gaps after a note is added (onInteractionChanged)', async () => {
      renderContactDetail();
      await screen.findByTestId('profile-gaps-panel');
      await waitFor(() => expect(mockGapAnalysis).toHaveBeenCalled());
      const callsBefore = mockGapAnalysis.mock.calls.length;

      await act(async () => {
        entityNotesOptions.current?.onInteractionChanged?.();
      });

      await waitFor(() => {
        expect(mockGapAnalysis.mock.calls.length).toBeGreaterThan(callsBefore);
      });
    });

    it('opens the single page-level LinkCompanyDialog and refetches gaps once linked', async () => {
      mockGapAnalysis.mockResolvedValue({
        success: true,
        data: [gap('missing_company_relation')],
      });
      renderContactDetail();

      await user.click(
        await screen.findByTestId('profile-gap-missing_company_relation-action')
      );

      expect(screen.getAllByTestId('link-company-dialog-host')).toHaveLength(1);
      const callsBefore = mockGapAnalysis.mock.calls.length;
      const detailCallsBefore = mockContactClientGetDetail.mock.calls.length;

      await user.click(screen.getByTestId('mock-link-company-linked'));

      await waitFor(() => {
        expect(mockGapAnalysis.mock.calls.length).toBeGreaterThan(callsBefore);
      });
      expect(mockContactClientGetDetail.mock.calls.length).toBeGreaterThan(
        detailCallsBefore
      );
    });
  });
});
