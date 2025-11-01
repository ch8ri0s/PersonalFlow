/**
 * ContactDetailsTab Component Test Suite
 * Tests rendering, multi-field display, and user interactions
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { ContactDetailsTab } from '../../../../src/renderer/src/components/ContactDetail/ContactDetailsTab';
import type { Contact } from '../../../../src/renderer/src/types/contacts';

// Mock UI components
vi.mock('../../../../src/renderer/src/ui', () => ({
  Button: ({ children, onClick, className, disabled, ...props }: any) => (
    <button
      onClick={onClick}
      className={className}
      disabled={disabled}
      data-testid={props['data-testid']}
    >
      {children}
    </button>
  ),
}));

describe('ContactDetailsTab', () => {
  let mockOnEdit: ReturnType<typeof vi.fn>;
  let mockOnDelete: ReturnType<typeof vi.fn>;
  let mockOnEnhance: ReturnType<typeof vi.fn>;

  const mockContactBasic: Contact = {
    id: 'contact-123',
    firstName: 'John',
    lastName: 'Doe',
    email: 'john@example.com',
    phone: '+1-555-1234',
    company: 'Acme Corp',
    title: 'Software Engineer',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-02T00:00:00Z',
  };

  beforeEach(() => {
    mockOnEdit = vi.fn();
    mockOnDelete = vi.fn();
    mockOnEnhance = vi.fn();
  });

  describe('basic rendering', () => {
    it('should render contact basic information', () => {
      render(
        <ContactDetailsTab
          contact={mockContactBasic}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      expect(screen.getByText('John')).toBeInTheDocument();
      expect(screen.getByText('Doe')).toBeInTheDocument();
      expect(screen.getByText('Acme Corp')).toBeInTheDocument();
      expect(screen.getByText('Software Engineer')).toBeInTheDocument();
    });

    it('should render action buttons', () => {
      render(
        <ContactDetailsTab
          contact={mockContactBasic}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      expect(screen.getByText('Edit')).toBeInTheDocument();
      expect(screen.getByText('Delete')).toBeInTheDocument();
      expect(screen.getByText('Enhance')).toBeInTheDocument();
    });

    it('should handle missing optional fields gracefully', () => {
      const minimalContact: Contact = {
        id: 'contact-456',
        firstName: 'Jane',
        lastName: 'Smith',
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: '2024-01-02T00:00:00Z',
      };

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
      expect(screen.getByText('Smith')).toBeInTheDocument();
      expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument();
    });
  });

  describe('action button interactions', () => {
    it('should call onEdit when Edit button is clicked', () => {
      render(
        <ContactDetailsTab
          contact={mockContactBasic}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      fireEvent.click(screen.getByText('Edit'));
      expect(mockOnEdit).toHaveBeenCalledTimes(1);
    });

    it('should call onDelete when Delete button is clicked', () => {
      render(
        <ContactDetailsTab
          contact={mockContactBasic}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      fireEvent.click(screen.getByText('Delete'));
      expect(mockOnDelete).toHaveBeenCalledTimes(1);
    });

    it('should call onEnhance when Enhance button is clicked', () => {
      render(
        <ContactDetailsTab
          contact={mockContactBasic}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      fireEvent.click(screen.getByText('Enhance'));
      expect(mockOnEnhance).toHaveBeenCalledTimes(1);
    });

    it('should disable Enhance button when loading', () => {
      render(
        <ContactDetailsTab
          contact={mockContactBasic}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={true}
        />
      );

      const enhanceButton = screen.getByText('Enhancing…');
      expect(enhanceButton).toBeDisabled();
    });

    it('should show loading text on Enhance button when loading', () => {
      render(
        <ContactDetailsTab
          contact={mockContactBasic}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={true}
        />
      );

      expect(screen.getByText('Enhancing…')).toBeInTheDocument();
      expect(screen.queryByText('Enhance')).not.toBeInTheDocument();
    });
  });

  describe('multi-email display', () => {
    it('should display multiple emails with types and primary indicator', () => {
      const contactWithEmails: Contact = {
        ...mockContactBasic,
        emails: [
          {
            id: 'email-1',
            contactId: 'contact-123',
            email: 'john.work@example.com',
            type: 'work',
            isPrimary: true,
            createdAt: '2024-01-01',
          },
          {
            id: 'email-2',
            contactId: 'contact-123',
            email: 'john.personal@example.com',
            type: 'personal',
            isPrimary: false,
            createdAt: '2024-01-02',
          },
          {
            id: 'email-3',
            contactId: 'contact-123',
            email: 'john.other@example.com',
            type: 'other',
            isPrimary: false,
            createdAt: '2024-01-03',
          },
        ],
      };

      render(
        <ContactDetailsTab
          contact={contactWithEmails}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      expect(screen.getByText('john.work@example.com')).toBeInTheDocument();
      expect(screen.getByText('john.personal@example.com')).toBeInTheDocument();
      expect(screen.getByText('john.other@example.com')).toBeInTheDocument();

      // Check for type labels
      const workLabels = screen.getAllByText('(work)');
      expect(workLabels.length).toBeGreaterThan(0);
      expect(screen.getByText('(personal)')).toBeInTheDocument();
      expect(screen.getByText('(other)')).toBeInTheDocument();

      // Check for primary indicator
      expect(screen.getByText('Primary')).toBeInTheDocument();
    });

    it('should render email links with mailto', () => {
      const contactWithEmails: Contact = {
        ...mockContactBasic,
        emails: [
          {
            id: 'email-1',
            contactId: 'contact-123',
            email: 'test@example.com',
            type: 'work',
            isPrimary: true,
            createdAt: '2024-01-01',
          },
        ],
      };

      render(
        <ContactDetailsTab
          contact={contactWithEmails}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      const emailLink = screen.getByText('test@example.com');
      expect(emailLink).toHaveAttribute('href', 'mailto:test@example.com');
    });

    it('should show "No email" when emails array is empty', () => {
      const contactNoEmails: Contact = {
        ...mockContactBasic,
        emails: [],
      };

      render(
        <ContactDetailsTab
          contact={contactNoEmails}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      expect(screen.getByText('No email')).toBeInTheDocument();
    });
  });

  describe('multi-phone display', () => {
    it('should display multiple phones with types and primary indicator', () => {
      const contactWithPhones: Contact = {
        ...mockContactBasic,
        phones: [
          {
            id: 'phone-1',
            contactId: 'contact-123',
            phone: '+1-555-1111',
            type: 'mobile',
            isWhatsapp: false,
            isPrimary: true,
            createdAt: '2024-01-01',
          },
          {
            id: 'phone-2',
            contactId: 'contact-123',
            phone: '+1-555-2222',
            type: 'work',
            isWhatsapp: false,
            isPrimary: false,
            createdAt: '2024-01-02',
          },
          {
            id: 'phone-3',
            contactId: 'contact-123',
            phone: '+1-555-3333',
            type: 'home',
            isWhatsapp: false,
            isPrimary: false,
            createdAt: '2024-01-03',
          },
        ],
      };

      render(
        <ContactDetailsTab
          contact={contactWithPhones}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      expect(screen.getByText('+1-555-1111')).toBeInTheDocument();
      expect(screen.getByText('+1-555-2222')).toBeInTheDocument();
      expect(screen.getByText('+1-555-3333')).toBeInTheDocument();

      // Check for type labels
      expect(screen.getByText('(mobile)')).toBeInTheDocument();
      const workLabels = screen.getAllByText('(work)');
      expect(workLabels.length).toBeGreaterThan(0);
      expect(screen.getByText('(home)')).toBeInTheDocument();

      // Check for primary indicator
      expect(screen.getByText('Primary')).toBeInTheDocument();
    });

    it('should render phone links with tel protocol', () => {
      const contactWithPhones: Contact = {
        ...mockContactBasic,
        phones: [
          {
            id: 'phone-1',
            contactId: 'contact-123',
            phone: '+1-555-9999',
            type: 'mobile',
            isWhatsapp: false,
            isPrimary: true,
            createdAt: '2024-01-01',
          },
        ],
      };

      render(
        <ContactDetailsTab
          contact={contactWithPhones}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      const phoneLink = screen.getByText('+1-555-9999');
      expect(phoneLink).toHaveAttribute('href', 'tel:+1-555-9999');
    });

    it('should show "No phone" when phones array is empty', () => {
      const contactNoPhones: Contact = {
        ...mockContactBasic,
        phones: [],
      };

      render(
        <ContactDetailsTab
          contact={contactNoPhones}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      expect(screen.getByText('No phone')).toBeInTheDocument();
    });
  });

  describe('video platform display', () => {
    it('should display video platforms with badges', () => {
      const contactWithVideoPlatforms: Contact = {
        ...mockContactBasic,
        meeting_ids: [
          {
            id: 'meet-1',
            contactId: 'contact-123',
            platform: 'zoom',
            meetingId: '123-456-789',
            personalLink: 'https://zoom.us/j/123456789',
            displayName: 'John Zoom',
            isPrimary: true,
            createdAt: '2024-01-01',
          },
          {
            id: 'meet-2',
            contactId: 'contact-123',
            platform: 'google_meet',
            meetingId: 'meet.google.com/abc',
            personalLink: 'https://meet.google.com/abc',
            displayName: null,
            isPrimary: false,
            createdAt: '2024-01-02',
          },
        ],
      };

      render(
        <ContactDetailsTab
          contact={contactWithVideoPlatforms}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      expect(screen.getByText('Video Platforms')).toBeInTheDocument();
      expect(screen.getByText('zoom')).toBeInTheDocument();
      expect(screen.getByText('google meet')).toBeInTheDocument();
    });

    it('should render platform links when personal_link is available', () => {
      const contactWithVideoPlatforms: Contact = {
        ...mockContactBasic,
        meeting_ids: [
          {
            id: 'meet-1',
            contactId: 'contact-123',
            platform: 'zoom',
            meetingId: '123-456-789',
            personalLink: 'https://zoom.us/j/123456789',
            displayName: 'John Zoom',
            isPrimary: true,
            createdAt: '2024-01-01',
          },
        ],
      };

      render(
        <ContactDetailsTab
          contact={contactWithVideoPlatforms}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      const link = screen.getByText('John Zoom');
      expect(link).toHaveAttribute('href', 'https://zoom.us/j/123456789');
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    });

    it('should show account_id when personal_link is not available', () => {
      const contactWithVideoPlatforms: Contact = {
        ...mockContactBasic,
        meeting_ids: [
          {
            id: 'meet-1',
            contactId: 'contact-123',
            platform: 'zoom',
            meetingId: '123-456-789',
            personalLink: null,
            displayName: null,
            isPrimary: true,
            createdAt: '2024-01-01',
          },
        ],
      };

      // Add account_id to the meeting object
      (contactWithVideoPlatforms.meeting_ids![0] as any).account_id = 'john.zoom.account';

      render(
        <ContactDetailsTab
          contact={contactWithVideoPlatforms}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      expect(screen.getByText('john.zoom.account')).toBeInTheDocument();
    });

    it('should not display video platforms section when no platforms exist', () => {
      const contactNoVideoPlatforms: Contact = {
        ...mockContactBasic,
        meeting_ids: [],
      };

      render(
        <ContactDetailsTab
          contact={contactNoVideoPlatforms}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      expect(screen.queryByText('Video Platforms')).not.toBeInTheDocument();
    });

    it('should display primary indicator for primary video platform', () => {
      const contactWithVideoPlatforms: Contact = {
        ...mockContactBasic,
        meeting_ids: [
          {
            id: 'meet-1',
            contactId: 'contact-123',
            platform: 'zoom',
            meetingId: '123-456-789',
            isPrimary: true,
            createdAt: '2024-01-01',
          },
        ],
      };

      render(
        <ContactDetailsTab
          contact={contactWithVideoPlatforms}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      expect(screen.getByText('Primary')).toBeInTheDocument();
    });
  });

  describe('additional information section', () => {
    it('should display location when available', () => {
      const contactWithLocation: Contact = {
        ...mockContactBasic,
        location: 'San Francisco, CA',
      };

      render(
        <ContactDetailsTab
          contact={contactWithLocation}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      expect(screen.getByText('Location')).toBeInTheDocument();
      expect(screen.getByText('San Francisco, CA')).toBeInTheDocument();
    });

    it('should display bio when available', () => {
      const contactWithBio: Contact = {
        ...mockContactBasic,
        bio: 'Experienced software engineer with a passion for clean code.',
      };

      render(
        <ContactDetailsTab
          contact={contactWithBio}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      expect(screen.getByText('Bio')).toBeInTheDocument();
      expect(
        screen.getByText('Experienced software engineer with a passion for clean code.')
      ).toBeInTheDocument();
    });

    it('should display last_contacted date when available', () => {
      const contactWithLastContacted: Contact = {
        ...mockContactBasic,
        last_contacted: '2024-06-15T10:30:00Z',
      };

      render(
        <ContactDetailsTab
          contact={contactWithLastContacted}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      expect(screen.getByText('Last Contacted')).toBeInTheDocument();
      // Date formatting depends on locale
      expect(screen.getByText(/6\/15\/2024|15\/6\/2024/)).toBeInTheDocument();
    });

    it('should not display additional information section when no data is available', () => {
      const contactNoAdditional: Contact = {
        ...mockContactBasic,
        location: undefined,
        bio: undefined,
        last_contacted: undefined,
      };

      render(
        <ContactDetailsTab
          contact={contactNoAdditional}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      expect(screen.queryByText('Additional')).not.toBeInTheDocument();
    });
  });

  describe('conditional rendering', () => {
    it('should show "No contact methods" message when all methods are empty', () => {
      const contactNoMethods: Contact = {
        ...mockContactBasic,
        emails: [],
        phones: [],
        meeting_ids: [],
      };

      render(
        <ContactDetailsTab
          contact={contactNoMethods}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      expect(screen.getByText('No contact methods added yet.')).toBeInTheDocument();
    });

    it('should not show "No contact methods" when at least one method exists', () => {
      const contactWithOneMethod: Contact = {
        ...mockContactBasic,
        emails: [
          {
            id: 'email-1',
            contactId: 'contact-123',
            email: 'test@example.com',
            type: 'work',
            isPrimary: true,
            createdAt: '2024-01-01',
          },
        ],
        phones: [],
        meeting_ids: [],
      };

      render(
        <ContactDetailsTab
          contact={contactWithOneMethod}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      expect(
        screen.queryByText('No contact methods added yet.')
      ).not.toBeInTheDocument();
    });
  });

  describe('BadgePlatform component', () => {
    it('should format platform name correctly', () => {
      const contactWithPlatforms: Contact = {
        ...mockContactBasic,
        meeting_ids: [
          {
            id: 'meet-1',
            contactId: 'contact-123',
            platform: 'google_meet',
            meetingId: '123',
            isPrimary: true,
            createdAt: '2024-01-01',
          },
        ],
      };

      render(
        <ContactDetailsTab
          contact={contactWithPlatforms}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      // Badge should replace underscores with spaces
      expect(screen.getByText('google meet')).toBeInTheDocument();
    });

    it('should handle other platform type', () => {
      const contactWithOtherPlatform: Contact = {
        ...mockContactBasic,
        meeting_ids: [
          {
            id: 'meet-1',
            contactId: 'contact-123',
            platform: 'other',
            meetingId: '123',
            isPrimary: true,
            createdAt: '2024-01-01',
          },
        ],
      };

      render(
        <ContactDetailsTab
          contact={contactWithOtherPlatform}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
          onEnhance={mockOnEnhance}
          loadingEnhancement={false}
        />
      );

      expect(screen.getByText('other')).toBeInTheDocument();
    });
  });
});
