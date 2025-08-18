import { vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EditContactModal } from '../../../src/renderer/src/components/EditContactModal';
import type { Contact, ContactEmail, ContactPhone, ContactMeetingId } from '../../../src/types/database';

// Mock UI components
vi.mock('../../../src/renderer/src/components/ui/dialog', () => ({
  Dialog: ({ open, children }: any) => open ? <div data-testid="dialog">{children}</div> : null,
  DialogContent: ({ children }: any) => <div data-testid="dialog-content">{children}</div>,
  DialogHeader: ({ children }: any) => <div data-testid="dialog-header">{children}</div>,
  DialogTitle: ({ children }: any) => <h2 data-testid="dialog-title">{children}</h2>,
  DialogDescription: ({ children }: any) => <p data-testid="dialog-description">{children}</p>,
  DialogFooter: ({ children }: any) => <div data-testid="dialog-footer">{children}</div>,
}));

vi.mock('../../../src/renderer/src/components/ui/button', () => ({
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

vi.mock('../../../src/renderer/src/components/ui/input', () => ({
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

vi.mock('../../../src/renderer/src/components/ui/label', () => ({
  Label: ({ children, htmlFor }: any) => (
    <label htmlFor={htmlFor} data-testid="label">
      {children}
    </label>
  ),
}));

vi.mock('../../../src/renderer/src/components/ui/badge', () => ({
  Badge: ({ children, className, ...props }: any) => (
    <span className={className} data-testid="badge" {...props}>
      {children}
    </span>
  ),
}));

describe('Contact Update Fix Validation', () => {
  const mockOnSubmit = vi.fn();
  const mockOnClose = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockContactWithFullData: Contact = {
    id: 'test-contact-id',
    first_name: 'John',
    last_name: 'Doe',
    email: 'john.work@test.com',
    phone: '+1234567890',
    user_id: 'user-123',
    created_at: '2023-01-01T00:00:00Z',
    updated_at: '2023-01-01T00:00:00Z',
    emails: [
      {
        id: 'email-1',
        contact_id: 'test-contact-id',
        email: 'john.work@test.com',
        type: 'work',
        is_primary: true,
        created_at: '2023-01-01T00:00:00Z'
      },
      {
        id: 'email-2',
        contact_id: 'test-contact-id',
        email: 'john.personal@test.com',
        type: 'personal',
        is_primary: false,
        created_at: '2023-01-01T00:00:00Z'
      }
    ] as ContactEmail[],
    phones: [
      {
        id: 'phone-1',
        contact_id: 'test-contact-id',
        phone: '+1234567890',
        type: 'work',
        is_whatsapp: false,
        is_primary: true,
        created_at: '2023-01-01T00:00:00Z'
      },
      {
        id: 'phone-2',
        contact_id: 'test-contact-id',
        phone: '+0987654321',
        type: 'mobile',
        is_whatsapp: true,
        is_primary: false,
        created_at: '2023-01-01T00:00:00Z'
      }
    ] as ContactPhone[],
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
        platform: 'teams',
        meeting_id: 'teams-meeting-456',
        is_primary: false,
        created_at: '2023-01-01T00:00:00Z'
      }
    ] as ContactMeetingId[]
  };

  test('should properly populate form with existing multi-field data', () => {
    render(
      <EditContactModal
        isOpen={true}
        onClose={mockOnClose}
        onSubmit={mockOnSubmit}
        contact={mockContactWithFullData}
      />
    );

    // Verify all existing emails are displayed
    expect(screen.getByText('john.work@test.com')).toBeInTheDocument();
    expect(screen.getByText('john.personal@test.com')).toBeInTheDocument();

    // Verify all existing phones are displayed
    expect(screen.getByText('+1234567890')).toBeInTheDocument();
    expect(screen.getByText('+0987654321')).toBeInTheDocument();

    // Verify all existing meetings are displayed
    expect(screen.getByText('123-456-789')).toBeInTheDocument();
    expect(screen.getByText('teams-meeting-456')).toBeInTheDocument();
    expect(screen.getByText('zoom')).toBeInTheDocument();
    expect(screen.getByText('teams')).toBeInTheDocument();
  });

  test('should handle contact method removal correctly', async () => {
    const user = userEvent.setup();
    
    render(
      <EditContactModal
        isOpen={true}
        onClose={mockOnClose}
        onSubmit={mockOnSubmit}
        contact={mockContactWithFullData}
      />
    );

    // Remove one email
    const emailBadges = screen.getAllByTestId('badge');
    const workEmailBadge = emailBadges.find(badge => 
      badge.textContent?.includes('john.work@test.com')
    );
    
    expect(workEmailBadge).toBeDefined();
    
    const removeButton = workEmailBadge!.querySelector('button');
    expect(removeButton).toBeDefined();
    
    await user.click(removeButton!);

    // Email should be removed from the form
    await waitFor(() => {
      expect(screen.queryByText('john.work@test.com')).not.toBeInTheDocument();
    });

    // Other email should still be there
    expect(screen.getByText('john.personal@test.com')).toBeInTheDocument();
  });

  test('should handle contact method addition correctly', async () => {
    const user = userEvent.setup();
    
    render(
      <EditContactModal
        isOpen={true}
        onClose={mockOnClose}
        onSubmit={mockOnSubmit}
        contact={mockContactWithFullData}
      />
    );

    // Add new email
    const emailInput = screen.getByTestId('email');
    await user.type(emailInput, 'new@email.com');
    
    const addEmailBtn = screen.getAllByRole('button', { name: 'Add' })[0]; // First Add button is for email
    await user.click(addEmailBtn);

    // New email should appear
    await waitFor(() => {
      expect(screen.getByText('new@email.com')).toBeInTheDocument();
    });

    // Original emails should still be there
    expect(screen.getByText('john.work@test.com')).toBeInTheDocument();
    expect(screen.getByText('john.personal@test.com')).toBeInTheDocument();
  });

  test('should submit complete contact method data structure', async () => {
    const user = userEvent.setup();
    
    render(
      <EditContactModal
        isOpen={true}
        onClose={mockOnClose}
        onSubmit={mockOnSubmit}
        contact={mockContactWithFullData}
      />
    );

    // Add a new email
    const emailInput = screen.getByTestId('email');
    await user.type(emailInput, 'additional@test.com');
    await user.click(screen.getAllByRole('button', { name: 'Add' })[0]);

    // Add a new phone
    const phoneInput = screen.getByTestId('phone');
    await user.type(phoneInput, '+5555555555');
    await user.click(screen.getAllByRole('button', { name: 'Add' })[1]); // Second Add button is for phone

    // Add a new meeting
    const meetingSelect = screen.getByDisplayValue('Zoom');
    await user.selectOptions(meetingSelect, 'google_meet');
    
    const meetingInput = screen.getByTestId('meeting');
    await user.type(meetingInput, 'meet.google.com/new');
    // Find the meeting add button by looking for the video icon
    const meetingButtons = screen.getAllByRole('button');
    const meetingAddBtn = meetingButtons.find(btn => 
      btn.querySelector('svg') && btn.closest('.space-y-1\\.5')?.querySelector('input[data-testid="meeting"]')
    );
    await user.click(meetingAddBtn!);

    // Submit form
    const submitButton = screen.getByRole('button', { name: /save changes/i });
    await user.click(submitButton);

    // Verify form data includes all contact methods
    await waitFor(() => {
      expect(mockOnSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          first_name: 'John',
          last_name: 'Doe',
          emails: expect.arrayContaining([
            'john.work@test.com',
            'john.personal@test.com',
            'additional@test.com'
          ]),
          phones: expect.arrayContaining([
            '+1234567890',
            '+0987654321',
            '+5555555555'
          ]),
          meeting_ids: expect.arrayContaining([
            { meeting_id: '123-456-789', platform: 'zoom' },
            { meeting_id: 'teams-meeting-456', platform: 'teams' },
            { meeting_id: 'meet.google.com/new', platform: 'google_meet' }
          ])
        })
      );
    });
  });

  test('should handle empty contact (no existing multi-field data)', () => {
    const emptyContact: Contact = {
      id: 'empty-contact',
      first_name: 'Empty',
      last_name: 'Contact',
      user_id: 'user-123',
      created_at: '2023-01-01T00:00:00Z',
      updated_at: '2023-01-01T00:00:00Z'
    };

    render(
      <EditContactModal
        isOpen={true}
        onClose={mockOnClose}
        onSubmit={mockOnSubmit}
        contact={emptyContact}
      />
    );

    // Should not show any existing contact method badges
    const badges = screen.queryAllByTestId('badge');
    const contactMethodBadges = badges.filter(badge => 
      badge.textContent?.includes('@') || 
      badge.textContent?.includes('+') ||
      badge.textContent?.includes('zoom') ||
      badge.textContent?.includes('teams')
    );
    
    expect(contactMethodBadges).toHaveLength(0);

    // Form inputs should be empty
    expect(screen.getByTestId('email')).toHaveValue('');
    expect(screen.getByTestId('phone')).toHaveValue('');
    expect(screen.getByTestId('meeting')).toHaveValue('');
  });

  test('should validate contact method formats', async () => {
    const user = userEvent.setup();
    
    render(
      <EditContactModal
        isOpen={true}
        onClose={mockOnClose}
        onSubmit={mockOnSubmit}
        contact={mockContactWithFullData}
      />
    );

    // Test invalid email
    const emailInput = screen.getByTestId('email');
    await user.type(emailInput, 'invalid-email');
    
    const addEmailBtn = screen.getAllByRole('button', { name: 'Add' })[0];
    expect(addEmailBtn).toBeDisabled();

    // Test valid email
    await user.clear(emailInput);
    await user.type(emailInput, 'valid@email.com');
    expect(addEmailBtn).toBeEnabled();

    // Test invalid phone
    const phoneInput = screen.getByTestId('phone');
    await user.type(phoneInput, 'invalid-phone');
    
    const addPhoneBtn = screen.getAllByRole('button', { name: 'Add' })[1]; // Second Add button is for phone
    expect(addPhoneBtn).toBeDisabled();

    // Test valid phone
    await user.clear(phoneInput);
    await user.type(phoneInput, '+1234567890');
    expect(addPhoneBtn).toBeEnabled();
  });

  test('should prevent duplicate contact methods', async () => {
    const user = userEvent.setup();
    
    render(
      <EditContactModal
        isOpen={true}
        onClose={mockOnClose}
        onSubmit={mockOnSubmit}
        contact={mockContactWithFullData}
      />
    );

    // Try to add existing email
    const emailInput = screen.getByTestId('email');
    await user.type(emailInput, 'john.work@test.com'); // Already exists
    
    const addEmailBtn = screen.getAllByRole('button', { name: 'Add' })[0];
    expect(addEmailBtn).toBeDisabled();

    // Try to add existing phone
    const phoneInput = screen.getByTestId('phone');
    await user.type(phoneInput, '+1234567890'); // Already exists
    
    const addPhoneBtn = screen.getAllByRole('button', { name: 'Add' })[1]; // Second Add button is for phone
    expect(addPhoneBtn).toBeDisabled();
  });
});