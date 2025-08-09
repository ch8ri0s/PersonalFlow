import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ContactDetailsTab } from '../ContactDetailsTab';
import type { Contact } from '../../../types/contacts';

describe('ContactDetailsTab', () => {
  const mockContact: Contact = {
    id: 'test-id',
    first_name: 'John',
    last_name: 'Doe',
    company: 'Test Company',
    title: 'Software Engineer',
    email: 'john@example.com',
    phone: '+1234567890',
    location: 'New York',
    bio: 'A software engineer',
    last_contacted: '2024-01-01T00:00:00Z',
    methods: [
      {
        id: '1',
        type: 'email',
        value: 'john@example.com',
        is_primary: true,
        subtype: 'work',
      },
      {
        id: '2',
        type: 'email',
        value: 'john@personal.com',
        is_primary: false,
        subtype: 'personal',
      },
      {
        id: '3',
        type: 'phone',
        value: '+1234567890',
        is_primary: true,
        subtype: 'mobile',
      },
      {
        id: '4',
        type: 'phone',
        value: '+0987654321',
        is_primary: false,
        subtype: 'work',
      },
    ],
    user_id: 'user-123',
    created_at: '2023-01-01T00:00:00Z',
    updated_at: '2023-01-01T00:00:00Z',
  } as any;

  const mockOnEdit = jest.fn();
  const mockOnDelete = jest.fn();
  const mockOnEnhance = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should render contact basic information', () => {
    render(
      <ContactDetailsTab
        contact={mockContact}
        onEdit={mockOnEdit}
        onDelete={mockOnDelete}
        onEnhance={mockOnEnhance}
        loadingEnhancement={false}
      />
    );

    expect(screen.getByText('John')).toBeInTheDocument();
    expect(screen.getByText('Doe')).toBeInTheDocument();
    expect(screen.getByText('Test Company')).toBeInTheDocument();
    expect(screen.getByText('Software Engineer')).toBeInTheDocument();
  });

  it('should display contact methods correctly', () => {
    render(
      <ContactDetailsTab
        contact={mockContact}
        onEdit={mockOnEdit}
        onDelete={mockOnDelete}
        onEnhance={mockOnEnhance}
        loadingEnhancement={false}
      />
    );

    // Check emails
    expect(screen.getByText('john@example.com')).toBeInTheDocument();
    expect(screen.getByText('john@personal.com')).toBeInTheDocument();

    // Check phones
    expect(screen.getByText('+1234567890')).toBeInTheDocument();
    expect(screen.getByText('+0987654321')).toBeInTheDocument();
  });

  it('should display primary indicators for contact methods', () => {
    render(
      <ContactDetailsTab
        contact={mockContact}
        onEdit={mockOnEdit}
        onDelete={mockOnDelete}
        onEnhance={mockOnEnhance}
        loadingEnhancement={false}
      />
    );

    const primaryBadges = screen.getAllByText('Primary');
    expect(primaryBadges).toHaveLength(2); // One for email, one for phone
  });

  it('should call onEdit when edit button is clicked', () => {
    render(
      <ContactDetailsTab
        contact={mockContact}
        onEdit={mockOnEdit}
        onDelete={mockOnDelete}
        onEnhance={mockOnEnhance}
        loadingEnhancement={false}
      />
    );

    const editButton = screen.getByRole('button', { name: /edit contact/i });
    fireEvent.click(editButton);

    expect(mockOnEdit).toHaveBeenCalledTimes(1);
  });

  it('should call onDelete when delete button is clicked', () => {
    render(
      <ContactDetailsTab
        contact={mockContact}
        onEdit={mockOnEdit}
        onDelete={mockOnDelete}
        onEnhance={mockOnEnhance}
        loadingEnhancement={false}
      />
    );

    const deleteButton = screen.getByRole('button', { name: /delete/i });
    fireEvent.click(deleteButton);

    expect(mockOnDelete).toHaveBeenCalledTimes(1);
  });

  it('should call onEnhance when enhance button is clicked', () => {
    render(
      <ContactDetailsTab
        contact={mockContact}
        onEdit={mockOnEdit}
        onDelete={mockOnDelete}
        onEnhance={mockOnEnhance}
        loadingEnhancement={false}
      />
    );

    const enhanceButton = screen.getByRole('button', { name: /enhance/i });
    fireEvent.click(enhanceButton);

    expect(mockOnEnhance).toHaveBeenCalledTimes(1);
  });

  it('should show loading state for enhance button', () => {
    render(
      <ContactDetailsTab
        contact={mockContact}
        onEdit={mockOnEdit}
        onDelete={mockOnDelete}
        onEnhance={mockOnEnhance}
        loadingEnhancement={true}
      />
    );

    expect(screen.getByText('Enhancing...')).toBeInTheDocument();
    const enhanceButton = screen.getByRole('button', { name: /enhancing/i });
    expect(enhanceButton).toBeDisabled();
  });

  it('should display additional information when available', () => {
    render(
      <ContactDetailsTab
        contact={mockContact}
        onEdit={mockOnEdit}
        onDelete={mockOnDelete}
        onEnhance={mockOnEnhance}
        loadingEnhancement={false}
      />
    );

    expect(screen.getByText('New York')).toBeInTheDocument();
    expect(screen.getByText('A software engineer')).toBeInTheDocument();
    expect(screen.getByText('1/1/2024')).toBeInTheDocument(); // Formatted date
  });

  it('should handle contact with minimal information', () => {
    const minimalContact: Contact = {
      id: 'test-id',
      first_name: 'Jane',
      user_id: 'user-123',
      created_at: '2023-01-01T00:00:00Z',
      updated_at: '2023-01-01T00:00:00Z',
    } as any;

    render(
      <ContactDetailsTab
        contact={minimalContact}
        onEdit={mockOnEdit}
        onDelete={mockOnDelete}
        onEnhance={mockOnEnhance}
        loadingEnhancement={false}
      />
    );

    expect(screen.getByText('Jane')).toBeInTheDocument();
    expect(screen.getByText('No email')).toBeInTheDocument();
    expect(screen.getByText('No phone')).toBeInTheDocument();
  });

  it('should display meetings section when meeting_ids are present', () => {
    const contactWithMeetings = {
      ...mockContact,
      meeting_ids: [
        {
          id: '1',
          meeting_id: '123-456-789',
          platform: 'zoom',
          is_primary: true,
        },
        {
          id: '2',
          meeting_id: 'meet.google.com/abc',
          platform: 'google_meet',
          is_primary: false,
        },
      ],
    };

    render(
      <ContactDetailsTab
        contact={contactWithMeetings as any}
        onEdit={mockOnEdit}
        onDelete={mockOnDelete}
        onEnhance={mockOnEnhance}
        loadingEnhancement={false}
      />
    );

    expect(screen.getByText('Meetings')).toBeInTheDocument();
    expect(screen.getByText('123-456-789')).toBeInTheDocument();
    expect(screen.getByText('meet.google.com/abc')).toBeInTheDocument();
  });
});
