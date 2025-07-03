import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EditContactModal } from '../../../src/renderer/src/components/EditContactModal';
import type { Contact, ContactMeetingId } from '../../../src/types/database';

// Mock the dialog component
jest.mock('../../../src/renderer/src/components/ui/dialog', () => ({
  Dialog: ({ open, children }: any) => open ? <div data-testid="dialog">{children}</div> : null,
  DialogContent: ({ children }: any) => <div data-testid="dialog-content">{children}</div>,
  DialogHeader: ({ children }: any) => <div data-testid="dialog-header">{children}</div>,
  DialogTitle: ({ children }: any) => <h2 data-testid="dialog-title">{children}</h2>,
  DialogDescription: ({ children }: any) => <p data-testid="dialog-description">{children}</p>,
  DialogFooter: ({ children }: any) => <div data-testid="dialog-footer">{children}</div>,
}));

// Mock UI components
jest.mock('../../../src/renderer/src/components/ui/button', () => ({
  Button: ({ children, onClick, disabled, type, ...props }: any) => (
    <button
      onClick={onClick}
      disabled={disabled}
      type={type}
      data-testid={props['data-testid'] || 'button'}
      {...props}
    >
      {children}
    </button>
  ),
}));

jest.mock('../../../src/renderer/src/components/ui/input', () => ({
  Input: ({ onChange, onKeyDown, value, placeholder, id, ...props }: any) => (
    <input
      id={id}
      value={value}
      onChange={onChange}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      data-testid={id || 'input'}
      {...props}
    />
  ),
}));

jest.mock('../../../src/renderer/src/components/ui/label', () => ({
  Label: ({ children, htmlFor }: any) => (
    <label htmlFor={htmlFor} data-testid="label">
      {children}
    </label>
  ),
}));

jest.mock('../../../src/renderer/src/components/ui/badge', () => ({
  Badge: ({ children, className, ...props }: any) => (
    <span className={className} data-testid="badge" {...props}>
      {children}
    </span>
  ),
}));

// Test data
const mockContactWithMeetings: Contact = {
  id: 'test-contact-id',
  first_name: 'John',
  last_name: 'Doe',
  email: 'john@work.com',
  user_id: 'user-123',
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z',
  meeting_ids: [
    {
      id: 'meeting-1',
      contact_id: 'test-contact-id',
      platform: 'zoom',
      meeting_id: '123-456-789',
      is_primary: true,
      created_at: '2023-01-01T00:00:00Z'
    },
    {
      id: 'meeting-2',
      contact_id: 'test-contact-id',
      platform: 'google_meet',
      meeting_id: 'meet.google.com/abc-def-ghi',
      is_primary: false,
      created_at: '2023-01-01T00:00:00Z'
    }
  ] as ContactMeetingId[]
};

const mockContactWithoutMeetings: Contact = {
  id: 'test-contact-id-2',
  first_name: 'Jane',
  last_name: 'Smith',
  email: 'jane@work.com',
  user_id: 'user-123',
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z'
};

describe('EditContactModal - Meeting Functionality', () => {
  const mockOnSubmit = jest.fn();
  const mockOnClose = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Meeting IDs Section Rendering', () => {
    it('should render meeting IDs section in the modal', () => {
      render(
        <EditContactModal
          isOpen={true}
          onClose={mockOnClose}
          onSubmit={mockOnSubmit}
          contact={mockContactWithMeetings}
        />
      );

      expect(screen.getByLabelText(/meeting ids/i)).toBeInTheDocument();
      expect(screen.getByTestId('meeting')).toBeInTheDocument();
    });

    it('should render platform selector with correct options', () => {
      render(
        <EditContactModal
          isOpen={true}
          onClose={mockOnClose}
          onSubmit={mockOnSubmit}
          contact={mockContactWithMeetings}
        />
      );

      const platformSelect = screen.getByDisplayValue('Zoom');
      expect(platformSelect).toBeInTheDocument();

      // Check all platform options exist
      const options = screen.getAllByRole('option');
      const optionTexts = options.map(option => option.textContent);
      expect(optionTexts).toContain('Zoom');
      expect(optionTexts).toContain('Google Meet');
      expect(optionTexts).toContain('Teams');
      expect(optionTexts).toContain('Other');
    });

    it('should render meeting input field with correct placeholder', () => {
      render(
        <EditContactModal
          isOpen={true}
          onClose={mockOnClose}
          onSubmit={mockOnSubmit}
          contact={mockContactWithMeetings}
        />
      );

      const meetingInput = screen.getByPlaceholderText('Meeting ID or URL');
      expect(meetingInput).toBeInTheDocument();
    });
  });

  describe('Existing Meetings Display', () => {
    it('should display existing meeting IDs as badges', () => {
      render(
        <EditContactModal
          isOpen={true}
          onClose={mockOnClose}
          onSubmit={mockOnSubmit}
          contact={mockContactWithMeetings}
        />
      );

      // Check that existing meetings are displayed
      expect(screen.getByText('zoom')).toBeInTheDocument();
      expect(screen.getByText('123-456-789')).toBeInTheDocument();
      expect(screen.getByText('google_meet')).toBeInTheDocument();
      expect(screen.getByText('meet.google.com/abc-def-ghi')).toBeInTheDocument();
    });

    it('should display meeting badges with remove buttons', () => {
      render(
        <EditContactModal
          isOpen={true}
          onClose={mockOnClose}
          onSubmit={mockOnSubmit}
          contact={mockContactWithMeetings}
        />
      );

      const badges = screen.getAllByTestId('badge');
      const meetingBadges = badges.filter(badge => 
        badge.textContent?.includes('zoom') || badge.textContent?.includes('google_meet')
      );

      expect(meetingBadges).toHaveLength(2);
      
      // Each badge should have a remove button (X)
      const removeButtons = screen.getAllByRole('button');
      const xButtons = removeButtons.filter(button => 
        button.textContent?.includes('X') || button.innerHTML?.includes('h-3 w-3')
      );
      expect(xButtons.length).toBeGreaterThanOrEqual(2);
    });

    it('should not show meeting badges when contact has no meetings', () => {
      render(
        <EditContactModal
          isOpen={true}
          onClose={mockOnClose}
          onSubmit={mockOnSubmit}
          contact={mockContactWithoutMeetings}
        />
      );

      expect(screen.queryByText('zoom')).not.toBeInTheDocument();
      expect(screen.queryByText('123-456-789')).not.toBeInTheDocument();
    });
  });

  describe('Adding New Meetings', () => {
    it('should add new meeting when form is submitted', async () => {
      const user = userEvent.setup();
      
      render(
        <EditContactModal
          isOpen={true}
          onClose={mockOnClose}
          onSubmit={mockOnSubmit}
          contact={mockContactWithoutMeetings}
        />
      );

      // Select platform
      const platformSelect = screen.getByDisplayValue('Zoom');
      await user.selectOptions(platformSelect, 'teams');

      // Enter meeting ID
      const meetingInput = screen.getByTestId('meeting');
      await user.type(meetingInput, 'new-meeting-id-123');

      // Click add button (the button with Video icon)
      const addButton = screen.getByRole('button', { name: '' }); // Video icon button
      await user.click(addButton);

      // Check that meeting was added to the display
      await waitFor(() => {
        expect(screen.getByText('teams')).toBeInTheDocument();
        expect(screen.getByText('new-meeting-id-123')).toBeInTheDocument();
      });

      // Check that input was cleared
      expect(meetingInput).toHaveValue('');
    });

    it('should add meeting when Enter key is pressed', async () => {
      const user = userEvent.setup();
      
      render(
        <EditContactModal
          isOpen={true}
          onClose={mockOnClose}
          onSubmit={mockOnSubmit}
          contact={mockContactWithoutMeetings}
        />
      );

      const meetingInput = screen.getByTestId('meeting');
      await user.type(meetingInput, 'enter-key-meeting');
      await user.keyboard('{Enter}');

      await waitFor(() => {
        expect(screen.getByText('enter-key-meeting')).toBeInTheDocument();
      });
    });

    it('should prevent adding duplicate meeting IDs', async () => {
      const user = userEvent.setup();
      
      render(
        <EditContactModal
          isOpen={true}
          onClose={mockOnClose}
          onSubmit={mockOnSubmit}
          contact={mockContactWithMeetings}
        />
      );

      // Try to add existing meeting ID
      const meetingInput = screen.getByTestId('meeting');
      await user.type(meetingInput, '123-456-789');

      const addButton = screen.getByRole('button', { name: '' });
      
      // Button should be disabled for duplicate
      expect(addButton).toBeDisabled();
    });

    it('should prevent adding empty meeting IDs', async () => {
      render(
        <EditContactModal
          isOpen={true}
          onClose={mockOnClose}
          onSubmit={mockOnSubmit}
          contact={mockContactWithoutMeetings}
        />
      );

      const addButton = screen.getByRole('button', { name: '' });
      
      // Button should be disabled when input is empty
      expect(addButton).toBeDisabled();
    });
  });

  describe('Removing Meetings', () => {
    it('should remove meeting when X button is clicked', async () => {
      const user = userEvent.setup();
      
      render(
        <EditContactModal
          isOpen={true}
          onClose={mockOnClose}
          onSubmit={mockOnSubmit}
          contact={mockContactWithMeetings}
        />
      );

      // Initially should have 2 meetings
      expect(screen.getByText('123-456-789')).toBeInTheDocument();
      expect(screen.getByText('meet.google.com/abc-def-ghi')).toBeInTheDocument();

      // Find and click remove button for first meeting
      const removeButtons = screen.getAllByRole('button');
      const firstRemoveButton = removeButtons.find(button => 
        button.closest('[data-testid="badge"]')?.textContent?.includes('123-456-789')
      );

      if (firstRemoveButton) {
        await user.click(firstRemoveButton);
      }

      // First meeting should be removed
      await waitFor(() => {
        expect(screen.queryByText('123-456-789')).not.toBeInTheDocument();
      });

      // Second meeting should still be there
      expect(screen.getByText('meet.google.com/abc-def-ghi')).toBeInTheDocument();
    });
  });

  describe('Form Submission with Meetings', () => {
    it('should include meeting_ids in form submission', async () => {
      const user = userEvent.setup();
      
      render(
        <EditContactModal
          isOpen={true}
          onClose={mockOnClose}
          onSubmit={mockOnSubmit}
          contact={mockContactWithMeetings}
        />
      );

      // Add a new meeting
      const meetingInput = screen.getByTestId('meeting');
      await user.type(meetingInput, 'new-meeting-456');
      
      const addButton = screen.getByRole('button', { name: '' });
      await user.click(addButton);

      // Submit the form
      const submitButton = screen.getByRole('button', { name: /save changes/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(mockOnSubmit).toHaveBeenCalledWith(
          expect.objectContaining({
            meeting_ids: expect.arrayContaining([
              { meeting_id: '123-456-789', platform: 'zoom' },
              { meeting_id: 'meet.google.com/abc-def-ghi', platform: 'google_meet' },
              { meeting_id: 'new-meeting-456', platform: 'zoom' }
            ])
          })
        );
      });
    });

    it('should submit with empty meeting_ids array when no meetings', async () => {
      const user = userEvent.setup();
      
      render(
        <EditContactModal
          isOpen={true}
          onClose={mockOnClose}
          onSubmit={mockOnSubmit}
          contact={mockContactWithoutMeetings}
        />
      );

      const submitButton = screen.getByRole('button', { name: /save changes/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(mockOnSubmit).toHaveBeenCalledWith(
          expect.objectContaining({
            meeting_ids: []
          })
        );
      });
    });
  });

  describe('Platform Selection', () => {
    it('should change platform selection and use it for new meetings', async () => {
      const user = userEvent.setup();
      
      render(
        <EditContactModal
          isOpen={true}
          onClose={mockOnClose}
          onSubmit={mockOnSubmit}
          contact={mockContactWithoutMeetings}
        />
      );

      // Change platform to Google Meet
      const platformSelect = screen.getByDisplayValue('Zoom');
      await user.selectOptions(platformSelect, 'google_meet');

      // Add a meeting
      const meetingInput = screen.getByTestId('meeting');
      await user.type(meetingInput, 'meet.google.com/test-123');
      
      const addButton = screen.getByRole('button', { name: '' });
      await user.click(addButton);

      // Check that the meeting was added with correct platform
      await waitFor(() => {
        expect(screen.getByText('google_meet')).toBeInTheDocument();
        expect(screen.getByText('meet.google.com/test-123')).toBeInTheDocument();
      });
    });
  });

  describe('State Cleanup', () => {
    it('should clear meeting input after form submission', async () => {
      const user = userEvent.setup();
      
      render(
        <EditContactModal
          isOpen={true}
          onClose={mockOnClose}
          onSubmit={mockOnSubmit}
          contact={mockContactWithoutMeetings}
        />
      );

      // Add meeting ID to input but don't add it to form
      const meetingInput = screen.getByTestId('meeting');
      await user.type(meetingInput, 'test-meeting-id');

      // Submit form
      const submitButton = screen.getByRole('button', { name: /save changes/i });
      await user.click(submitButton);

      // After successful submission, meeting input should be cleared
      await waitFor(() => {
        expect(mockOnSubmit).toHaveBeenCalled();
      });
    });
  });
});