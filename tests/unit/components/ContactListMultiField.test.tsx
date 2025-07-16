import React from 'react';
import { render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import ContactList from '../../../src/renderer/src/components/ContactList';
import type { Contact, ContactEmail, ContactPhone, ContactMeetingId } from '../../../src/types/database';

// Mock react-router-dom Link component
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  Link: ({ to, children, ...props }: any) => <a href={to} {...props}>{children}</a>,
}));

// Test data with multi-field information
const mockContactWithMultiFields: Contact = {
  id: 'contact-1',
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
      contact_id: 'contact-1',
      email: 'john@work.com',
      type: 'work',
      is_primary: true,
      created_at: '2023-01-01T00:00:00Z'
    },
    {
      id: 'email-2',
      contact_id: 'contact-1',
      email: 'john@personal.com',
      type: 'personal',
      is_primary: false,
      created_at: '2023-01-01T00:00:00Z'
    },
    {
      id: 'email-3',
      contact_id: 'contact-1',
      email: 'john@other.com',
      type: 'other',
      is_primary: false,
      created_at: '2023-01-01T00:00:00Z'
    }
  ] as ContactEmail[],
  phones: [
    {
      id: 'phone-1',
      contact_id: 'contact-1',
      phone: '+1234567890',
      type: 'work',
      is_whatsapp: false,
      is_primary: true,
      created_at: '2023-01-01T00:00:00Z'
    },
    {
      id: 'phone-2',
      contact_id: 'contact-1',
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
      contact_id: 'contact-1',
      platform: 'zoom',
      meeting_id: '123-456-789',
      is_primary: true,
      created_at: '2023-01-01T00:00:00Z'
    },
    {
      id: 'meeting-2',
      contact_id: 'contact-1',
      platform: 'google_meet',
      meeting_id: 'meet.google.com/abc-def-ghi',
      is_primary: false,
      created_at: '2023-01-01T00:00:00Z'
    }
  ] as ContactMeetingId[]
};

const mockContactWithSingleFields: Contact = {
  id: 'contact-2',
  first_name: 'Jane',
  last_name: 'Smith',
  email: 'jane@company.com',
  phone: '+1111111111',
  company: 'Design Co',
  job_title: 'Designer',
  user_id: 'user-123',
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z',
  emails: [
    {
      id: 'email-4',
      contact_id: 'contact-2',
      email: 'jane@company.com',
      type: 'work',
      is_primary: true,
      created_at: '2023-01-01T00:00:00Z'
    }
  ] as ContactEmail[],
  phones: [
    {
      id: 'phone-3',
      contact_id: 'contact-2',
      phone: '+1111111111',
      type: 'work',
      is_whatsapp: false,
      is_primary: true,
      created_at: '2023-01-01T00:00:00Z'
    }
  ] as ContactPhone[]
};

const mockContactWithLegacyFields: Contact = {
  id: 'contact-3',
  first_name: 'Bob',
  last_name: 'Wilson',
  email: 'bob@legacy.com',
  phone: '+2222222222',
  company: 'Legacy Corp',
  user_id: 'user-123',
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z'
};

const renderContactList = (contacts: Contact[] = [mockContactWithMultiFields]) => {
  return render(
    <BrowserRouter>
      <ContactList contacts={contacts} />
    </BrowserRouter>
  );
};

describe('ContactList Multi-Field Display', () => {
  describe('Multiple Emails Display', () => {
    it('should display primary email with +X more indicator', () => {
      renderContactList([mockContactWithMultiFields]);

      // Should show primary email
      expect(screen.getByText('john@work.com')).toBeInTheDocument();
      
      // Should show +2 more indicator (3 total - 1 displayed = 2 more)
      expect(screen.getByText('+2 more')).toBeInTheDocument();
    });

    it('should display email as clickable mailto link', () => {
      renderContactList([mockContactWithMultiFields]);

      const emailLink = screen.getByRole('link', { name: 'john@work.com' });
      expect(emailLink).toHaveAttribute('href', 'mailto:john@work.com');
    });

    it('should display single email without +more indicator', () => {
      renderContactList([mockContactWithSingleFields]);

      expect(screen.getByText('jane@company.com')).toBeInTheDocument();
      expect(screen.queryByText('+1 more')).not.toBeInTheDocument();
    });

    it('should fallback to legacy email field when emails array is empty', () => {
      renderContactList([mockContactWithLegacyFields]);

      expect(screen.getByText('bob@legacy.com')).toBeInTheDocument();
    });
  });

  describe('Multiple Phones Display', () => {
    it('should display primary phone with +X more indicator', () => {
      renderContactList([mockContactWithMultiFields]);

      // Should show primary phone
      expect(screen.getByText('+1234567890')).toBeInTheDocument();
      
      // Should show +1 more indicator (2 total - 1 displayed = 1 more)
      expect(screen.getByText('+1 more')).toBeInTheDocument();
    });

    it('should display WhatsApp indicator when available', () => {
      renderContactList([mockContactWithMultiFields]);

      // Should show WhatsApp badge (since one of the phones has is_whatsapp: true)
      expect(screen.getByText('WhatsApp')).toBeInTheDocument();
    });

    it('should display phone as clickable tel link', () => {
      renderContactList([mockContactWithMultiFields]);

      const phoneLink = screen.getByRole('link', { name: '+1234567890' });
      expect(phoneLink).toHaveAttribute('href', 'tel:+1234567890');
    });

    it('should display single phone without +more indicator', () => {
      renderContactList([mockContactWithSingleFields]);

      expect(screen.getByText('+1111111111')).toBeInTheDocument();
      expect(screen.queryByText('+1 more')).not.toBeInTheDocument();
    });

    it('should not display WhatsApp indicator when no phones have WhatsApp', () => {
      renderContactList([mockContactWithSingleFields]);

      expect(screen.queryByText('WhatsApp')).not.toBeInTheDocument();
    });
  });

  describe('Meeting IDs Display', () => {
    it('should display primary meeting ID with platform and +more indicator', () => {
      renderContactList([mockContactWithMultiFields]);

      // Should show primary meeting ID
      expect(screen.getByText('123-456-789')).toBeInTheDocument();
      
      // Should show platform badge
      expect(screen.getByText('Zoom')).toBeInTheDocument();
      
      // Should show +1 more indicator (2 total - 1 displayed = 1 more)
      expect(screen.getByText('+1 more')).toBeInTheDocument();
    });

    it('should not display meetings section when no meetings exist', () => {
      renderContactList([mockContactWithSingleFields]);

      expect(screen.queryByText('123-456-789')).not.toBeInTheDocument();
      expect(screen.queryByText('Zoom')).not.toBeInTheDocument();
    });

    it('should handle platform name formatting correctly', () => {
      renderContactList([mockContactWithMultiFields]);

      // Platform should be properly formatted
      expect(screen.getByText('Zoom')).toBeInTheDocument();
    });
  });

  describe('Multi-Field Prioritization', () => {
    it('should prioritize primary fields over non-primary fields', () => {
      const contactWithNonPrimaryFirst: Contact = {
        ...mockContactWithMultiFields,
        emails: [
          {
            id: 'email-2',
            contact_id: 'contact-1',
            email: 'john@personal.com',
            type: 'personal',
            is_primary: false,
            created_at: '2023-01-01T00:00:00Z'
          },
          {
            id: 'email-1',
            contact_id: 'contact-1',
            email: 'john@work.com',
            type: 'work',
            is_primary: true,
            created_at: '2023-01-01T00:00:00Z'
          }
        ] as ContactEmail[]
      };

      renderContactList([contactWithNonPrimaryFirst]);

      // Should display primary email even though it's second in array
      expect(screen.getByText('john@work.com')).toBeInTheDocument();
    });

    it('should fallback to first item when no primary is set', () => {
      const contactWithNoPrimary: Contact = {
        ...mockContactWithMultiFields,
        emails: [
          {
            id: 'email-1',
            contact_id: 'contact-1',
            email: 'first@test.com',
            type: 'work',
            is_primary: false,
            created_at: '2023-01-01T00:00:00Z'
          },
          {
            id: 'email-2',
            contact_id: 'contact-1',
            email: 'second@test.com',
            type: 'personal',
            is_primary: false,
            created_at: '2023-01-01T00:00:00Z'
          }
        ] as ContactEmail[]
      };

      renderContactList([contactWithNoPrimary]);

      // Should display first email when no primary is set
      expect(screen.getByText('first@test.com')).toBeInTheDocument();
    });
  });

  describe('Multiple Contacts Display', () => {
    it('should display multi-field information for all contacts', () => {
      renderContactList([
        mockContactWithMultiFields,
        mockContactWithSingleFields,
        mockContactWithLegacyFields
      ]);

      // Check all contacts are displayed
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
      expect(screen.getByText('Bob Wilson')).toBeInTheDocument();

      // Check multi-field indicators
      expect(screen.getByText('+2 more')).toBeInTheDocument(); // John's emails
      expect(screen.getByText('+1 more')).toBeInTheDocument(); // John's phones/meetings
      
      // Check different contact methods are shown appropriately
      expect(screen.getByText('john@work.com')).toBeInTheDocument();
      expect(screen.getByText('jane@company.com')).toBeInTheDocument();
      expect(screen.getByText('bob@legacy.com')).toBeInTheDocument();
    });
  });

  describe('Empty States', () => {
    it('should display empty state when no contacts provided', () => {
      renderContactList([]);

      expect(screen.getByText('No contacts found')).toBeInTheDocument();
    });

    it('should handle null/undefined contacts array', () => {
      const { container } = render(
        <BrowserRouter>
          <ContactList contacts={undefined} />
        </BrowserRouter>
      );

      expect(screen.getByText('No contacts found')).toBeInTheDocument();
    });
  });

  describe('Action Buttons', () => {
    it('should display action buttons when showActions is true', () => {
      renderContactList([mockContactWithMultiFields]);

      expect(screen.getByRole('link', { name: /edit/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /notes/i })).toBeInTheDocument();
    });

    it('should not display action buttons when showActions is false', () => {
      render(
        <BrowserRouter>
          <ContactList contacts={[mockContactWithMultiFields]} showActions={false} />
        </BrowserRouter>
      );

      expect(screen.queryByRole('link', { name: /edit/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /notes/i })).not.toBeInTheDocument();
    });
  });
});