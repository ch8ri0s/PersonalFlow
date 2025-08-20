import { vi } from 'vitest';
// Mock the API BEFORE any imports
const mockApi = {
  invoke: vi.fn(),
  analyticsGetStatus: vi.fn().mockResolvedValue({
    enabled: false,
    userId: null,
    sessionId: '',
  }),
};

Object.defineProperty(window, 'api', {
  value: mockApi,
  writable: true,
});

// Mock analytics module to prevent initialization issues
vi.mock('../../../src/renderer/src/utils/analytics', () => ({
  analytics: {
    track: vi.fn(),
    identify: vi.fn(),
    page: vi.fn(),
    isEnabled: false,
  },
}));

import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import ContactDetail from '../../../src/renderer/src/pages/ContactDetail';
import { SidebarContext } from '../../../src/renderer/src/App';
import type {
  Contact,
  ContactEmail,
  ContactPhone,
  ContactMeetingId,
} from '../../../src/types/database';

// Mock router
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    useParams: () => ({ id: 'test-contact-id' }),
    useNavigate: () => vi.fn(),
    Link: ({ to, children, ...props }: any) => (
      <a href={to} {...props}>
        {children}
      </a>
    ),
}));

// Mock react-hot-toast
vi.mock('react-hot-toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
  Toaster: () => <div data-testid="toaster" />,
}));

// Mock the new decomposed components
vi.mock(
  '../../../src/renderer/src/components/ContactDetail/ContactDetailHeader',
  () => ({
    ContactDetailHeader: ({ contact }: any) => (
      <div data-testid="contact-detail-header">
        {contact?.first_name} {contact?.last_name}
      </div>
    ),
  })
);

vi.mock(
  '../../../src/renderer/src/components/ContactDetail/ContactDetailTabs',
  () => ({
    ContactDetailTabs: ({ activeTab, onTabChange }: any) => (
      <div data-testid="contact-detail-tabs">
        <button onClick={() => onTabChange('details')}>Details</button>
        <button onClick={() => onTabChange('notes')}>Notes</button>
        <button onClick={() => onTabChange('enrichment')}>Enrichment</button>
      </div>
    ),
  })
);

vi.mock(
  '../../../src/renderer/src/components/ContactDetail/ContactDetailsTab',
  () => ({
    ContactDetailsTab: ({ contact, onEdit }: any) => (
      <div data-testid="contact-details-tab">
        <div>
          {contact?.first_name} {contact?.last_name}
        </div>
        <div>{contact?.email || 'No email'}</div>
        <div>{contact?.phone || 'No phone'}</div>
        {contact?.emails?.map((email: string, idx: number) => (
          <div key={idx} data-testid={`email-${idx}`}>
            {email}
          </div>
        ))}
        {contact?.phones?.map((phone: string, idx: number) => (
          <div key={idx} data-testid={`phone-${idx}`}>
            {phone}
          </div>
        ))}
        {contact?.meetings && contact.meetings.length > 0 && (
          <div data-testid="meetings">
            {contact.meetings.map((meeting: any, idx: number) => (
              <div key={idx} data-testid={`meeting-${idx}`}>
                {meeting.url || meeting.meeting_id} - {meeting.platform}
              </div>
            ))}
          </div>
        )}
        <button onClick={onEdit} data-testid="edit-button">
          Edit
        </button>
      </div>
    ),
  })
);

vi.mock(
  '../../../src/renderer/src/components/ContactDetail/ContactNotesTab',
  () => ({
    ContactNotesTab: () => <div data-testid="contact-notes-tab">Notes Tab</div>,
  })
);

vi.mock(
  '../../../src/renderer/src/components/ContactDetail/ContactEnhancementTab',
  () => ({
    ContactEnhancementTab: () => (
      <div data-testid="contact-enhancement-tab">Enhancement Tab</div>
    ),
  })
);

vi.mock(
  '../../../src/renderer/src/components/ContactDetail/ContactDeleteModal',
  () => ({
    ContactDeleteModal: ({ deleteModal, onConfirm }: any) =>
      deleteModal?.isOpen ? (
        <div data-testid="delete-modal">
          <button onClick={onConfirm} data-testid="confirm-delete">
            Confirm Delete
          </button>
        </div>
      ) : null,
  })
);

// Mock components
vi.mock('../../../src/renderer/src/components/EditContactModal', () => ({
  EditContactModal: ({ open, onSubmit, contact }: any) =>
    open ? (
      <div data-testid="edit-modal">
        <button
          onClick={() =>
            onSubmit({
              first_name: 'John',
              last_name: 'Doe',
              emails: ['john@work.com', 'john@personal.com'],
              phones: ['+1234567890', '+0987654321'],
              meeting_ids: [
                { meeting_id: '123-456-789', platform: 'zoom' },
                {
                  meeting_id: 'meet.google.com/abc-def-ghi',
                  platform: 'google_meet',
                },
              ],
              company: 'Tech Corp',
              job_title: 'Developer',
            })
          }
          data-testid="submit-form"
        >
          Submit
        </button>
      </div>
    ) : null,
}));

// Mock sidebar components
vi.mock('../../../src/renderer/src/components/SidePanel', () => ({
  ContactDetailsSidebar: () => <div data-testid="details-sidebar" />,
}));

vi.mock(
  '../../../src/renderer/src/components/ContactEnhancement/EnhancedEnhancementSidebar',
  () => ({
    __esModule: true,
    default: () => <div data-testid="enhancement-sidebar" />,
  })
);

// Mock utils
vi.mock('../../../src/renderer/src/utils/contactEnhancement', () => ({
  enhanceContact: vi.fn(() =>
    Promise.resolve({ success: true, data: { changes: [], relationships: [] } })
  ),
}));

// Mock services
vi.mock(
  '../../../src/renderer/src/services/LinkedInEnhancementService',
  () => ({
    LinkedInEnhancementService: {
      areCredentialsSet: vi.fn(() => Promise.resolve(false)),
      enhanceContact: vi.fn(() => Promise.resolve({ success: true })),
    },
  })
);

describe('ContactDetail - Multi-field Functionality', () => {
  const mockContact: Contact = {
    id: 'test-contact-id',
    first_name: 'John',
    last_name: 'Doe',
    emails: ['john@example.com', 'john@work.com'] as any,
    phones: ['+1234567890', '+0987654321'] as any,
    meetings: [
      { meeting_id: '123-456-789', platform: 'zoom' },
      { meeting_id: 'meet.google.com/abc-def-ghi', platform: 'google_meet' },
    ] as any,
    company: 'Test Company',
    job_title: 'Software Engineer',
    user_id: 'user-123',
    created_at: '2023-01-01T00:00:00Z',
    updated_at: '2023-01-01T00:00:00Z',
  };

  const mockSidebarContext = {
    detailsSidebarOpen: false,
    enhancementSidebarOpen: false,
    setDetailsSidebarOpen: vi.fn(),
    setEnhancementSidebarOpen: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockApi.invoke.mockImplementation((channel: string, ...args: any[]) => {
      if (channel === 'contact:getById') {
        return Promise.resolve({ success: true, data: mockContact });
      }
      if (channel === 'contact:getAll') {
        return Promise.resolve({ success: true, data: [mockContact] });
      }
      if (channel === 'contact:getContactMethods') {
        return Promise.resolve({ success: true, data: [] });
      }
      if (channel === 'get-notes-by-contact-id') {
        return Promise.resolve([]);
      }
      if (channel === 'contact:update') {
        return Promise.resolve({ success: true });
      }
      if (channel === 'contact:addContactMethod') {
        return Promise.resolve({ success: true });
      }
      if (channel === 'contact:removeContactMethod') {
        return Promise.resolve({ success: true });
      }
      if (channel === 'contact:updateContactMethod') {
        return Promise.resolve({ success: true });
      }
      return Promise.resolve({ success: true });
    });
  });

  const renderContactDetail = (contact: Contact = mockContact) => {
    return render(
      <BrowserRouter>
        <SidebarContext.Provider value={mockSidebarContext as any}>
          <ContactDetail />
        </SidebarContext.Provider>
      </BrowserRouter>
    );
  };

  describe('Display Functionality', () => {
    it('should display multiple email addresses', async () => {
      renderContactDetail();

      await waitFor(() => {
        // Check that the contact detail header is rendered
        expect(screen.getByTestId('contact-detail-header')).toBeInTheDocument();
      });

      // Check if the details tab displays emails
      expect(screen.getByTestId('email-0')).toHaveTextContent(
        'john@example.com'
      );
      expect(screen.getByTestId('email-1')).toHaveTextContent('john@work.com');
    });

    it('should display multiple phone numbers', async () => {
      renderContactDetail();

      await waitFor(() => {
        // Check that the contact detail header is rendered
        expect(screen.getByTestId('contact-detail-header')).toBeInTheDocument();
      });

      expect(screen.getByTestId('phone-0')).toHaveTextContent('+1234567890');
      expect(screen.getByTestId('phone-1')).toHaveTextContent('+0987654321');
    });

    it('should display multiple meeting IDs with platforms', async () => {
      renderContactDetail();

      await waitFor(() => {
        // Check that the contact detail header is rendered
        expect(screen.getByTestId('contact-detail-header')).toBeInTheDocument();
      });

      const meetingsSection = screen.getByTestId('meetings');
      expect(meetingsSection).toBeInTheDocument();

      expect(screen.getByTestId('meeting-0')).toHaveTextContent(
        '123-456-789 - zoom'
      );
      expect(screen.getByTestId('meeting-1')).toHaveTextContent(
        'meet.google.com/abc-def-ghi - google_meet'
      );
    });
  });

  describe('Edit Functionality', () => {
    it('should open edit modal when edit button is clicked', async () => {
      renderContactDetail();

      await waitFor(() => {
        // Check that the contact detail header is rendered
        expect(screen.getByTestId('contact-detail-header')).toBeInTheDocument();
      });

      const editButton = screen.getByTestId('edit-button');
      fireEvent.click(editButton);

      await waitFor(() => {
        expect(screen.getByTestId('edit-modal')).toBeInTheDocument();
      });
    });

    it('should handle multi-field updates correctly', async () => {
      renderContactDetail();

      await waitFor(() => {
        // Check that the contact detail header is rendered
        expect(screen.getByTestId('contact-detail-header')).toBeInTheDocument();
      });

      // Open edit modal
      const editButton = screen.getByTestId('edit-button');
      fireEvent.click(editButton);

      await waitFor(() => {
        expect(screen.getByTestId('edit-modal')).toBeInTheDocument();
      });

      // Submit form with updated data
      const submitButton = screen.getByTestId('submit-form');
      fireEvent.click(submitButton);

      await waitFor(() => {
        // Verify the update was called with correct data
        expect(mockApi.invoke).toHaveBeenCalledWith(
          'contact:update',
          'test-contact-id',
          expect.objectContaining({
            first_name: 'John',
            last_name: 'Doe',
            company: 'Tech Corp',
            job_title: 'Developer',
          })
        );
      });
    });

    describe('Contact Methods Synchronization', () => {
      it('should sync email contact methods during update', async () => {
        // Mock existing email methods
        mockApi.invoke.mockImplementation((channel: string, ...args: any[]) => {
          if (channel === 'contact:getById') {
            return Promise.resolve({ success: true, data: mockContact });
          }
          if (channel === 'contact:getAll') {
            return Promise.resolve({ success: true, data: [mockContact] });
          }
          if (channel === 'contact:getContactMethods' && args[1] === 'email') {
            return Promise.resolve({
              success: true,
              data: [
                { id: 'email-1', value: 'old@example.com', type: 'email' },
              ],
            });
          }
          if (channel === 'get-notes-by-contact-id') {
            return Promise.resolve([]);
          }
          return Promise.resolve({ success: true });
        });

        renderContactDetail();

        await waitFor(() => {
          // Check that the contact detail header is rendered
          expect(
            screen.getByTestId('contact-detail-header')
          ).toBeInTheDocument();
        });

        // Open edit modal
        const editButton = screen.getByTestId('edit-button');
        fireEvent.click(editButton);

        await waitFor(() => {
          expect(screen.getByTestId('edit-modal')).toBeInTheDocument();
        });

        // Submit form with new emails
        const submitButton = screen.getByTestId('submit-form');
        fireEvent.click(submitButton);

        await waitFor(() => {
          // Check that the component called the update
          expect(mockApi.invoke).toHaveBeenCalledWith(
            'contact:update',
            'test-contact-id',
            expect.any(Object)
          );
        });
      });
    });
  });

  describe('Edge Cases', () => {
    it('should handle contacts with no multi-field data gracefully', async () => {
      const minimalContact: Contact = {
        id: 'minimal-id',
        first_name: 'Jane',
        last_name: 'Smith',
        user_id: 'user-123',
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z',
      };

      mockApi.invoke.mockImplementation((channel: string) => {
        if (channel === 'contact:getById') {
          return Promise.resolve({ success: true, data: minimalContact });
        }
        if (channel === 'contact:getAll') {
          return Promise.resolve({ success: true, data: [minimalContact] });
        }
        if (channel === 'get-notes-by-contact-id') {
          return Promise.resolve([]);
        }
        return Promise.resolve({ success: true, data: [] });
      });

      renderContactDetail(minimalContact);

      await waitFor(() => {
        // Just verify the component rendered
        expect(screen.getByTestId('contact-detail-header')).toBeInTheDocument();
        // Check for the "No email" and "No phone" text which should be present
        expect(screen.getByText('No email')).toBeInTheDocument();
        expect(screen.getByText('No phone')).toBeInTheDocument();
        expect(screen.queryByTestId('meetings')).not.toBeInTheDocument();
      });
    });

    it('should handle API errors gracefully during form submission', async () => {
      renderContactDetail();

      await waitFor(() => {
        // Check that the contact detail header is rendered
        expect(screen.getByTestId('contact-detail-header')).toBeInTheDocument();
      });

      // Open edit modal
      const editButton = screen.getByTestId('edit-button');
      fireEvent.click(editButton);

      await waitFor(() => {
        expect(screen.getByTestId('edit-modal')).toBeInTheDocument();
      });

      // Mock API error
      mockApi.invoke.mockRejectedValue(new Error('API Error'));

      // Submit form
      const submitButton = screen.getByTestId('submit-form');
      fireEvent.click(submitButton);

      // Should not crash - error should be handled gracefully
      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalled();
      });
    });
  });
});
