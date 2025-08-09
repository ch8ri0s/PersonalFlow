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

// Mock the API
const mockApi = {
  invoke: jest.fn(),
};

Object.defineProperty(window, 'api', {
  value: mockApi,
  writable: true,
});

// Mock router
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useParams: () => ({ id: 'test-contact-id' }),
  useNavigate: () => jest.fn(),
  Link: ({ to, children, ...props }: any) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

// Mock react-hot-toast
jest.mock('react-hot-toast', () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
  },
  Toaster: () => <div data-testid="toaster" />,
}));

// Mock components
jest.mock('../../../src/renderer/src/components/EditContactModal', () => ({
  EditContactModal: ({ isOpen, onSubmit, contact }: any) =>
    isOpen ? (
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

jest.mock(
  '../../../src/renderer/src/components/LinkedInCredentialsModal',
  () => ({
    LinkedInCredentialsModal: () => <div data-testid="linkedin-modal" />,
  })
);

// Mock sidebar components
jest.mock('../../../src/renderer/src/components/SidePanel', () => ({
  ContactDetailsSidebar: () => <div data-testid="details-sidebar" />,
}));

jest.mock(
  '../../../src/renderer/src/components/ContactEnhancement/EnhancedEnhancementSidebar',
  () => ({
    __esModule: true,
    default: () => <div data-testid="enhancement-sidebar" />,
  })
);

// Mock utils
jest.mock('../../../src/renderer/src/utils/ContactEnhancement', () => ({
  enhanceContact: jest.fn(() =>
    Promise.resolve({ success: true, data: { changes: [], relationships: [] } })
  ),
}));

jest.mock(
  '../../../src/renderer/src/services/LinkedInEnhancementService',
  () => ({
    LinkedInEnhancementService: {
      areCredentialsSet: jest.fn(() => Promise.resolve(true)),
    },
  })
);

jest.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    debug: jest.fn(),
    info: jest.fn(),
    error: jest.fn(),
  },
}));

// Test data
const mockContactWithMultiFields: Contact = {
  id: 'test-contact-id',
  first_name: 'John',
  last_name: 'Doe',
  email: 'john@work.com',
  phone: '+1234567890',
  company: 'Tech Corp',
  job_title: 'Senior Developer',
  user_id: 'user-123',
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z',
  emails: [
    {
      id: 'email-1',
      contact_id: 'test-contact-id',
      email: 'john@work.com',
      type: 'work',
      is_primary: true,
      created_at: '2023-01-01T00:00:00Z',
    },
    {
      id: 'email-2',
      contact_id: 'test-contact-id',
      email: 'john@personal.com',
      type: 'personal',
      is_primary: false,
      created_at: '2023-01-01T00:00:00Z',
    },
  ] as ContactEmail[],
  phones: [
    {
      id: 'phone-1',
      contact_id: 'test-contact-id',
      phone: '+1234567890',
      type: 'work',
      is_whatsapp: false,
      is_primary: true,
      created_at: '2023-01-01T00:00:00Z',
    },
    {
      id: 'phone-2',
      contact_id: 'test-contact-id',
      phone: '+0987654321',
      type: 'mobile',
      is_whatsapp: true,
      is_primary: false,
      created_at: '2023-01-01T00:00:00Z',
    },
  ] as ContactPhone[],
  meeting_ids: [
    {
      id: 'meeting-1',
      contact_id: 'test-contact-id',
      platform: 'zoom',
      meeting_id: '123-456-789',
      is_primary: true,
      created_at: '2023-01-01T00:00:00Z',
    },
    {
      id: 'meeting-2',
      contact_id: 'test-contact-id',
      platform: 'google_meet',
      meeting_id: 'meet.google.com/abc-def-ghi',
      is_primary: false,
      created_at: '2023-01-01T00:00:00Z',
    },
  ] as ContactMeetingId[],
};

const mockSidebarContext = {
  detailsSidebarOpen: false,
  enhancementSidebarOpen: false,
  setDetailsSidebarOpen: jest.fn(),
  setEnhancementSidebarOpen: jest.fn(),
};

const renderContactDetail = (contact: Contact = mockContactWithMultiFields) => {
  // Setup API mocks
  mockApi.invoke.mockImplementation((method: string) => {
    switch (method) {
      case 'contact:getById':
        return Promise.resolve({ success: true, data: contact });
      case 'contact:getAll':
        return Promise.resolve([contact]);
      case 'get-notes-by-contact-id':
        return Promise.resolve([]);
      default:
        return Promise.resolve({ success: true, data: [] });
    }
  });

  return render(
    <BrowserRouter>
      <SidebarContext.Provider value={mockSidebarContext}>
        <ContactDetail />
      </SidebarContext.Provider>
    </BrowserRouter>
  );
};

describe('ContactDetail Multi-Field Display', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Multiple Emails Display', () => {
    it('should display all email addresses with correct labels', async () => {
      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByText('Emails')).toBeInTheDocument();
      });

      // Check primary email
      expect(screen.getByText('john@work.com')).toBeInTheDocument();
      expect(screen.getAllByText('Primary')).toHaveLength(3); // Email, Phone, Meeting all have primary
      expect(screen.getAllByText('Work').length).toBeGreaterThanOrEqual(1);

      // Check secondary email
      expect(screen.getByText('john@personal.com')).toBeInTheDocument();
      expect(screen.getByText('Personal')).toBeInTheDocument();
    });

    it('should display clickable mailto links', async () => {
      renderContactDetail();

      await waitFor(() => {
        const workEmailLink = screen.getByRole('link', {
          name: 'john@work.com',
        });
        const personalEmailLink = screen.getByRole('link', {
          name: 'john@personal.com',
        });

        expect(workEmailLink).toHaveAttribute('href', 'mailto:john@work.com');
        expect(personalEmailLink).toHaveAttribute(
          'href',
          'mailto:john@personal.com'
        );
      });
    });

    it('should fallback to single email when emails array is empty', async () => {
      const contactWithSingleEmail = {
        ...mockContactWithMultiFields,
        emails: [],
        email: 'single@email.com',
      };

      renderContactDetail(contactWithSingleEmail);

      await waitFor(() => {
        expect(screen.getByText('Email')).toBeInTheDocument(); // Singular
        expect(screen.getByText('single@email.com')).toBeInTheDocument();
      });
    });
  });

  describe('Multiple Phones Display', () => {
    it('should display all phone numbers with correct labels', async () => {
      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByText('Phones')).toBeInTheDocument();
      });

      // Check primary phone
      expect(screen.getByText('+1234567890')).toBeInTheDocument();
      expect(screen.getAllByText('Primary')).toHaveLength(3); // Email, Phone, Meeting all have primary

      // Check secondary phone with WhatsApp indicator
      expect(screen.getByText('+0987654321')).toBeInTheDocument();
      expect(screen.getByText('WhatsApp')).toBeInTheDocument();
      expect(screen.getByText('Mobile')).toBeInTheDocument();
    });

    it('should display clickable tel links', async () => {
      renderContactDetail();

      await waitFor(() => {
        const workPhoneLink = screen.getByRole('link', { name: '+1234567890' });
        const mobilePhoneLink = screen.getByRole('link', {
          name: '+0987654321',
        });

        expect(workPhoneLink).toHaveAttribute('href', 'tel:+1234567890');
        expect(mobilePhoneLink).toHaveAttribute('href', 'tel:+0987654321');
      });
    });
  });

  describe('Meeting IDs Display', () => {
    it('should display all meeting IDs with platform badges', async () => {
      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByText('Meetings')).toBeInTheDocument();
      });

      // Check Zoom meeting
      expect(screen.getByText('123-456-789')).toBeInTheDocument();
      expect(screen.getByText('Zoom')).toBeInTheDocument();

      // Check Google Meet meeting
      expect(
        screen.getByText('meet.google.com/abc-def-ghi')
      ).toBeInTheDocument();
      expect(screen.getByText('Google_meet')).toBeInTheDocument();
    });

    it('should not display meetings section when no meetings exist', async () => {
      const contactWithoutMeetings = {
        ...mockContactWithMultiFields,
        meeting_ids: [],
      };

      renderContactDetail(contactWithoutMeetings);

      await waitFor(() => {
        expect(screen.queryByText('Meetings')).not.toBeInTheDocument();
        expect(screen.queryByText('123-456-789')).not.toBeInTheDocument();
      });
    });
  });

  describe('Form Submission with Multi-Field Data', () => {
    it('should handle multi-field form submission correctly', async () => {
      renderContactDetail();

      // Wait for component to load
      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      // Open edit modal
      const editButton = screen.getByRole('button', { name: /edit/i });
      fireEvent.click(editButton);

      await waitFor(() => {
        expect(screen.getByTestId('edit-modal')).toBeInTheDocument();
      });

      // Setup API mocks for form submission
      mockApi.invoke.mockImplementation((method: string, ...args: any[]) => {
        switch (method) {
          case 'contact:update':
            return Promise.resolve({ success: true });
          case 'contact:getContactMethods':
            return Promise.resolve({ success: true, data: [] });
          case 'contact:addContactMethod':
            return Promise.resolve({ success: true });
          case 'contact:getById':
            return Promise.resolve({
              success: true,
              data: mockContactWithMultiFields,
            });
          default:
            return Promise.resolve({ success: true, data: [] });
        }
      });

      // Submit form
      const submitButton = screen.getByTestId('submit-form');
      fireEvent.click(submitButton);

      await waitFor(() => {
        // Verify contact:update was called
        expect(mockApi.invoke).toHaveBeenCalledWith(
          'contact:update',
          'test-contact-id',
          expect.objectContaining({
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
          })
        );

        // Verify meeting contact methods were added
        expect(mockApi.invoke).toHaveBeenCalledWith(
          'contact:addContactMethod',
          'test-contact-id',
          {
            method_type: 'meeting',
            subtype: 'zoom',
            value: '123-456-789',
            is_primary: true,
          }
        );

        expect(mockApi.invoke).toHaveBeenCalledWith(
          'contact:addContactMethod',
          'test-contact-id',
          {
            method_type: 'meeting',
            subtype: 'google_meet',
            value: 'meet.google.com/abc-def-ghi',
            is_primary: false,
          }
        );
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

      renderContactDetail(minimalContact);

      await waitFor(() => {
        expect(screen.getByText('Jane Smith')).toBeInTheDocument();
        expect(screen.getByText('No email')).toBeInTheDocument();
        expect(screen.getByText('No phone')).toBeInTheDocument();
        expect(screen.queryByText('Meetings')).not.toBeInTheDocument();
      });
    });

    it('should handle API errors gracefully during form submission', async () => {
      renderContactDetail();

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      // Open edit modal
      const editButton = screen.getByRole('button', { name: /edit/i });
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
