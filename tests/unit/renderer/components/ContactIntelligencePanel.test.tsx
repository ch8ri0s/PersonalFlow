import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import ContactIntelligencePanel from '../../../../src/renderer/src/components/ContactIntelligence/ContactIntelligencePanel';

// Mock window.kg (current IPC API)
const mockKg = {
  invoke: vi.fn(),
  workflow: {
    createContact: vi.fn(),
  },
  analytics: {
    track: vi.fn(),
  },
};

Object.defineProperty(window, 'kg', {
  value: mockKg,
  writable: true,
  configurable: true,
});

// Keep window.api for backward compatibility in tests
const mockApi = {
  invoke: vi.fn(),
};

Object.defineProperty(window, 'api', {
  value: mockApi,
  writable: true,
  configurable: true,
});

// Mock all the hooks
vi.mock(
  '../../../../src/renderer/src/components/ContactIntelligence/hooks',
  () => ({
    useContactEnhancement: vi.fn(),
    useGmailSuggestions: vi.fn(),
    useDuplicateDetection: vi.fn(),
    useContactModalState: vi.fn(),
    useContactIntelligenceAnalytics: vi.fn(),
    useContactNameParsing: vi.fn(),
  })
);

// Mock logger
vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

// Mock error handling
vi.mock('../../../../utils/errorHandling', () => ({
  withComponentErrorHandling: (component: any) => component,
}));

// Mock UI components
vi.mock('../../../../src/renderer/src/ui', () => ({
  Tabs: ({ children, defaultValue, className }: any) => (
    <div
      data-testid="tabs"
      data-default-value={defaultValue}
      className={className}
    >
      {children}
    </div>
  ),
  TabsContent: ({ children, value, className }: any) => (
    <div data-testid={`tab-content-${value}`} className={className}>
      {children}
    </div>
  ),
  TabsList: ({ children, className }: any) => (
    <div data-testid="tabs-list" className={className}>
      {children}
    </div>
  ),
  TabsTrigger: ({ children, value, className }: any) => (
    <button data-testid={`tab-trigger-${value}`} className={className}>
      {children}
    </button>
  ),
  Alert: ({ children, className }: any) => (
    <div data-testid="alert" className={className}>
      {children}
    </div>
  ),
  AlertDescription: ({ children }: any) => (
    <div data-testid="alert-description">{children}</div>
  ),
}));

// Mock child components
vi.mock(
  '../../../../src/renderer/src/components/ContactIntelligence/DuplicateContactsPanel',
  () => ({
    default: ({
      duplicates,
      onLoadDuplicates,
      onPreviewMerge,
      onStartMerge,
    }: any) => (
      <div data-testid="duplicate-contacts-panel">
        <div data-testid="duplicates-count">{duplicates?.length || 0}</div>
        <button onClick={onLoadDuplicates}>Load Duplicates</button>
        <button onClick={() => onPreviewMerge({ id: 'test-duplicate' })}>
          Preview Merge
        </button>
        <button onClick={() => onStartMerge({ id: 'test-duplicate' })}>
          Start Merge
        </button>
      </div>
    ),
  })
);

vi.mock(
  '../../../../src/renderer/src/components/ContactIntelligence/GmailSuggestionsPanel',
  () => ({
    default: ({
      suggestions,
      onLoadSuggestions,
      onAddContact,
      onRejectSuggestion,
    }: any) => (
      <div data-testid="gmail-suggestions-panel">
        <div data-testid="suggestions-count">{suggestions?.length || 0}</div>
        <button onClick={onLoadSuggestions}>Load Suggestions</button>
        <button
          onClick={() =>
            onAddContact({ id: 'test-suggestion', email: 'test@example.com' })
          }
        >
          Add Contact
        </button>
        <button onClick={() => onRejectSuggestion({ id: 'test-suggestion' })}>
          Reject Suggestion
        </button>
      </div>
    ),
  })
);

vi.mock(
  '../../../../src/renderer/src/components/ContactIntelligence/ContactEnhancementPanel',
  () => ({
    default: ({ onLoadContact, onEnhanceContact, selectedContactId }: any) => (
      <div data-testid="contact-enhancement-panel">
        <div data-testid="selected-contact-id">{selectedContactId}</div>
        <button onClick={onLoadContact}>Load Contact</button>
        <button onClick={onEnhanceContact}>Enhance Contact</button>
      </div>
    ),
  })
);

vi.mock(
  '../../../../src/renderer/src/components/ContactIntelligence/ProfileDataPanel',
  () => ({
    default: ({ onLoadProfile }: any) => (
      <div data-testid="profile-data-panel">
        <button onClick={onLoadProfile}>Load Profile</button>
      </div>
    ),
  })
);

// Mock modal components
vi.mock(
  '../../../../src/renderer/src/components/ContactIntelligence/DuplicateMergeModal',
  () => ({
    default: ({ open, onConfirmMerge, mergeData }: any) =>
      open ? (
        <div data-testid="duplicate-merge-modal">
          <button onClick={() => onConfirmMerge(mergeData, {})}>
            Confirm Merge
          </button>
        </div>
      ) : null,
  })
);

vi.mock(
  '../../../../src/renderer/src/components/ContactIntelligence/GmailContactModal',
  () => ({
    default: ({ open, onAddContact, suggestion }: any) =>
      open ? (
        <div data-testid="gmail-contact-modal">
          <button onClick={() => onAddContact(suggestion)}>
            Add Gmail Contact
          </button>
        </div>
      ) : null,
  })
);

vi.mock('../../../../src/renderer/src/components/ContactModal', () => ({
  ContactModal: ({ open, onSubmit, initialData }: any) =>
    open ? (
      <div data-testid="contact-modal">
        <button
          onClick={() => {
            // Catch rejected promises to prevent unhandled rejection errors
            // The component re-throws after trackError, so we need to catch here
            Promise.resolve(onSubmit(initialData)).catch(() => {
              // Error already tracked by component, ignore here
            });
          }}
        >
          Submit Contact
        </button>
      </div>
    ) : null,
}));

describe('ContactIntelligencePanel', () => {
  let mockHooks: any;

  beforeEach(async () => {
    vi.clearAllMocks();

    // Setup default mock implementations for hooks
    mockHooks = {
      useContactEnhancement: {
        contact: null,
        enhancement: {
          loading: false,
          profileData: null,
          debugInfo: null,
          error: null,
        },
        loadContact: vi.fn(),
        enhance: vi.fn(),
      },
      useGmailSuggestions: {
        suggestions: [],
        loading: false,
        error: null,
        pagination: { currentPage: 1, totalPages: 1, itemsPerPage: 10 },
        blacklist: new Set(),
        loadSuggestions: vi.fn(),
        changePage: vi.fn(),
        rejectSuggestion: vi.fn(),
        refresh: vi.fn(),
        reset: vi.fn(),
      },
      useDuplicateDetection: {
        duplicates: [],
        loading: false,
        error: null,
        mergeInProgress: new Set(),
        scanForDuplicates: vi.fn(),
        mergeDuplicate: vi.fn(),
        previewMerge: vi.fn(),
        reset: vi.fn(),
      },
      useContactModalState: {
        isModalOpen: vi.fn(() => false),
        openDuplicatePreviewModal: vi.fn(),
        closeDuplicatePreviewModal: vi.fn(),
        openGmailDetailModal: vi.fn(),
        closeGmailDetailModal: vi.fn(),
        openStandardContactModal: vi.fn(),
        closeStandardContactModal: vi.fn(),
        getModalData: vi.fn(() => null),
      },
      useContactIntelligenceAnalytics: {
        trackGmailSuggestion: vi.fn(),
        trackError: vi.fn(),
      },
      useContactNameParsing: {
        parseFromGmailSuggestion: vi.fn(() => ({
          firstName: 'John',
          lastName: 'Doe',
          name: 'John Doe',
        })),
      },
    };

    // Apply mocks to the hook modules
    const hooks =
      await import('../../../../src/renderer/src/components/ContactIntelligence/hooks');
    Object.keys(mockHooks).forEach((hookName) => {
      vi.mocked(hooks[hookName]).mockReturnValue(mockHooks[hookName]);
    });
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('General Intelligence View (no selectedContactId)', () => {
    it('should render tabs for duplicates and Gmail suggestions', () => {
      render(<ContactIntelligencePanel />);

      expect(screen.getByTestId('tabs')).toBeInTheDocument();
      expect(screen.getByTestId('tab-trigger-duplicates')).toBeInTheDocument();
      expect(screen.getByTestId('tab-trigger-gmail')).toBeInTheDocument();
    });

    it('should display correct counts in tab labels', () => {
      // Mock some duplicates and suggestions
      mockHooks.useDuplicateDetection.duplicates = [
        { id: 'dup-1', name: 'Duplicate 1' },
        { id: 'dup-2', name: 'Duplicate 2' },
      ];
      mockHooks.useGmailSuggestions.suggestions = [
        { id: 'gmail-1', name: 'Gmail Suggestion 1' },
      ];

      render(<ContactIntelligencePanel />);

      expect(screen.getByTestId('tab-trigger-duplicates')).toHaveTextContent(
        'Duplicates (2)'
      );
      expect(screen.getByTestId('tab-trigger-gmail')).toHaveTextContent(
        'Gmail Suggestions (1)'
      );
    });

    it('should load duplicates and Gmail suggestions on mount', () => {
      render(<ContactIntelligencePanel />);

      expect(
        mockHooks.useDuplicateDetection.scanForDuplicates
      ).toHaveBeenCalled();
      expect(mockHooks.useGmailSuggestions.loadSuggestions).toHaveBeenCalled();
    });

    it('should render duplicate contacts panel with correct props', () => {
      const mockDuplicates = [{ id: 'dup-1', name: 'Test Duplicate' }];
      mockHooks.useDuplicateDetection.duplicates = mockDuplicates;
      mockHooks.useDuplicateDetection.loading = true;
      mockHooks.useDuplicateDetection.error = 'Test error';

      render(<ContactIntelligencePanel />);

      const panel = screen.getByTestId('duplicate-contacts-panel');
      expect(panel).toBeInTheDocument();
      expect(screen.getByTestId('duplicates-count')).toHaveTextContent('1');
    });

    it('should render Gmail suggestions panel with correct props', () => {
      const mockSuggestions = [{ id: 'gmail-1', name: 'Test Suggestion' }];
      mockHooks.useGmailSuggestions.suggestions = mockSuggestions;

      render(<ContactIntelligencePanel />);

      const panel = screen.getByTestId('gmail-suggestions-panel');
      expect(panel).toBeInTheDocument();
      expect(screen.getByTestId('suggestions-count')).toHaveTextContent('1');
    });
  });

  describe('Contact Enhancement View (with selectedContactId)', () => {
    it('should render enhancement panels when selectedContactId is provided', () => {
      render(<ContactIntelligencePanel selectedContactId="contact-123" />);

      expect(
        screen.getByTestId('contact-enhancement-panel')
      ).toBeInTheDocument();
      expect(screen.getByTestId('profile-data-panel')).toBeInTheDocument();
      expect(screen.getByTestId('selected-contact-id')).toHaveTextContent(
        'contact-123'
      );
    });

    it('should load contact data on mount with selectedContactId', () => {
      render(<ContactIntelligencePanel selectedContactId="contact-123" />);

      expect(mockHooks.useContactEnhancement.loadContact).toHaveBeenCalledWith(
        'contact-123'
      );
    });

    it('should not render tabs when in enhancement mode', () => {
      render(<ContactIntelligencePanel selectedContactId="contact-123" />);

      expect(screen.queryByTestId('tabs')).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('duplicate-contacts-panel')
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('gmail-suggestions-panel')
      ).not.toBeInTheDocument();
    });
  });

  describe('Gmail Suggestion Interactions', () => {
    it('should handle Gmail suggestion selection correctly', () => {
      render(<ContactIntelligencePanel />);

      const addContactButton = screen.getByText('Add Contact');
      fireEvent.click(addContactButton);

      expect(
        mockHooks.useContactModalState.openStandardContactModal
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          firstName: 'John',
          lastName: 'Doe',
          emails: [
            { id: 'email-0', value: 'test@example.com', isPrimary: true },
          ],
          phones: [],
          addresses: [],
          meetingIds: [],
          company: '',
          jobTitle: '',
          linkedinUrl: '',
          notes: expect.stringContaining('Gmail contact suggestion'),
        })
      );

      expect(
        mockHooks.useContactIntelligenceAnalytics.trackGmailSuggestion
      ).toHaveBeenCalledWith(
        'standard_modal_opened',
        'test-suggestion',
        expect.objectContaining({
          email: 'test@example.com',
          has_parsed_names: true,
        })
      );
    });

    it('should handle contact creation from Gmail suggestion', async () => {
      mockKg.workflow.createContact.mockResolvedValue({
        success: true,
        data: { id: 'new-contact-123' },
      });

      mockKg.invoke.mockResolvedValue({
        success: true,
        data: { id: 'method-123' },
      });

      render(<ContactIntelligencePanel />);

      // Simulate opening the modal
      mockHooks.useContactModalState.isModalOpen.mockReturnValue(true);
      mockHooks.useContactModalState.getModalData.mockReturnValue({
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-1234', isPrimary: true }],
        company: 'Test Corp',
        jobTitle: 'Developer',
      });

      const { rerender } = render(<ContactIntelligencePanel />);
      rerender(<ContactIntelligencePanel />);

      const submitButton = screen.getByText('Submit Contact');
      fireEvent.click(submitButton);

      await waitFor(() => {
        expect(mockKg.workflow.createContact).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              first_name: 'John',
              last_name: 'Doe',
              email: 'john@example.com',
              phone: '+1-555-1234',
              company: 'Test Corp',
              job_title: 'Developer',
            }),
          })
        );
      });

      await waitFor(() => {
        expect(mockKg.invoke).toHaveBeenCalledWith(
          'contact:addContactMethod',
          expect.objectContaining({
            contactId: 'new-contact-123',
            method_type: 'email',
            subtype: 'work',
            value: 'john@example.com',
            is_primary: true,
          })
        );
      });

      expect(
        mockHooks.useContactModalState.closeStandardContactModal
      ).toHaveBeenCalled();
      expect(mockHooks.useGmailSuggestions.refresh).toHaveBeenCalled();
    });
  });

  describe('Duplicate Interactions', () => {
    it('should handle duplicate preview correctly', () => {
      render(<ContactIntelligencePanel />);

      const previewButton = screen.getByText('Preview Merge');
      fireEvent.click(previewButton);

      expect(
        mockHooks.useContactModalState.openDuplicatePreviewModal
      ).toHaveBeenCalledWith({
        id: 'test-duplicate',
      });
    });

    it('should handle duplicate merge correctly', async () => {
      mockHooks.useDuplicateDetection.mergeDuplicate.mockResolvedValue({
        success: true,
        data: { mergedContactId: 'merged-123' },
      });

      render(<ContactIntelligencePanel />);

      const mergeButton = screen.getByText('Start Merge');
      fireEvent.click(mergeButton);

      await waitFor(() => {
        expect(
          mockHooks.useDuplicateDetection.mergeDuplicate
        ).toHaveBeenCalledWith('test-duplicate');
      });
    });
  });

  describe('Summary Alert', () => {
    it('should show alert when duplicates or suggestions exist', () => {
      mockHooks.useDuplicateDetection.duplicates = [
        { id: 'dup-1', name: 'Duplicate 1' },
        { id: 'dup-2', name: 'Duplicate 2' },
      ];
      mockHooks.useGmailSuggestions.suggestions = [
        { id: 'gmail-1', name: 'Suggestion 1' },
      ];

      render(<ContactIntelligencePanel />);

      const alert = screen.getByTestId('alert');
      expect(alert).toBeInTheDocument();

      const description = screen.getByTestId('alert-description');
      // Check for the combined message with both duplicates and suggestions
      expect(description).toHaveTextContent(/Found 2 potential duplicate/);
      expect(description).toHaveTextContent(/Found 1 new contact suggestion/);
    });

    it('should not show alert when no duplicates or suggestions exist', () => {
      render(<ContactIntelligencePanel />);

      expect(screen.queryByTestId('alert')).not.toBeInTheDocument();
    });
  });

  describe('Error Handling', () => {
    it('should handle contact creation errors gracefully', async () => {
      mockKg.workflow.createContact.mockRejectedValue(
        new Error('Creation failed')
      );

      render(<ContactIntelligencePanel />);

      // Mock modal open state
      mockHooks.useContactModalState.isModalOpen.mockReturnValue(true);
      mockHooks.useContactModalState.getModalData.mockReturnValue({
        firstName: 'John',
        lastName: 'Doe',
        emails: [],
        phones: [],
      });

      const { rerender } = render(<ContactIntelligencePanel />);
      rerender(<ContactIntelligencePanel />);

      const submitButton = screen.getByText('Submit Contact');

      fireEvent.click(submitButton);

      await waitFor(() => {
        expect(
          mockHooks.useContactIntelligenceAnalytics.trackError
        ).toHaveBeenCalledWith(
          'contact_creation',
          'Creation failed',
          expect.objectContaining({
            source: 'contact_intelligence_panel',
          })
        );
      });
    });
  });

  describe('Service Integration', () => {
    it('should use correct service endpoints for all operations', () => {
      render(<ContactIntelligencePanel />);

      // Should call intelligence service for duplicates
      expect(
        mockHooks.useDuplicateDetection.scanForDuplicates
      ).toHaveBeenCalled();

      // Should call Gmail service for suggestions
      expect(mockHooks.useGmailSuggestions.loadSuggestions).toHaveBeenCalled();
    });

    it('should track analytics events correctly', () => {
      render(<ContactIntelligencePanel />);

      const addContactButton = screen.getByText('Add Contact');
      fireEvent.click(addContactButton);

      expect(
        mockHooks.useContactIntelligenceAnalytics.trackGmailSuggestion
      ).toHaveBeenCalledWith(
        'standard_modal_opened',
        expect.any(String),
        expect.any(Object)
      );
    });
  });
});
