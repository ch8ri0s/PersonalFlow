/**
 * ContactList Component Test Suite
 * Tests multi-email/phone display, meeting IDs, and action interactions
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';
import ContactList from '../../../../src/renderer/src/components/ContactList';
import type { Contact } from '../../../../src/renderer/src/types/contacts';

// Wrapper component for tests that need router context
const renderWithRouter = (ui: React.ReactElement) => {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
};

// Mock delete confirmation hook - hoisted mock
const mockConfirmDelete = vi.fn();

// Mock the hooks module - both the barrel export and specific hook
vi.mock('../../../../src/renderer/src/hooks', () => ({
  useDeleteConfirmation: () => mockConfirmDelete,
  useTranslation: () => ({
    t: (key: string) => key,
    tContacts: (key: string) => {
      const translations: Record<string, string> = {
        unnamedContact: 'Unnamed Contact',
      };
      return translations[key] || key;
    },
    tCommon: (key: string) => {
      const translations: Record<string, string> = {
        noContactsFound: 'No contacts found',
        edit: 'Edit',
        delete: 'Delete',
        notes: 'Notes',
        whatsApp: 'WhatsApp',
      };
      return translations[key] || key;
    },
    setLanguage: vi.fn(),
    currentLanguage: 'en',
    supportedLanguages: ['en'],
    isReady: true,
  }),
}));

// Also mock the specific useDeleteConfirmation path for direct imports
vi.mock('../../../../src/renderer/src/hooks/ui/useDeleteConfirmation', () => ({
  useDeleteConfirmation: () => mockConfirmDelete,
}));

describe('ContactList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Setup default confirmation to immediately call onConfirm
    mockConfirmDelete.mockImplementation(({ onConfirm }: any) => onConfirm());
  });

  describe('basic rendering', () => {
    it('should render empty state when no contacts provided', () => {
      renderWithRouter(<ContactList contacts={[]} />);

      expect(screen.getByText('No contacts found')).toBeInTheDocument();
    });

    it('should render empty state when contacts is undefined', () => {
      renderWithRouter(<ContactList />);

      expect(screen.getByText('No contacts found')).toBeInTheDocument();
    });

    it('should render contact list with basic information', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          company: 'Acme Corp',
          jobTitle: 'Engineer',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Acme Corp')).toBeInTheDocument();
      expect(screen.getByText('Engineer')).toBeInTheDocument();
    });

    it('should render multiple contacts', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
        {
          id: 'contact-2',
          firstName: 'Jane',
          lastName: 'Smith',
          createdAt: '2024-01-02',
          updatedAt: '2024-01-02',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    });
  });

  describe('multi-email display', () => {
    it('should display single email from emails array', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          emails: [
            {
              id: 'email-1',
              contactId: 'contact-1',
              email: 'john@example.com',
              type: 'work',
              isPrimary: true,
              createdAt: '2024-01-01',
            },
          ],
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      const emailLink = screen.getByText('john@example.com');
      expect(emailLink).toBeInTheDocument();
      expect(emailLink).toHaveAttribute('href', 'mailto:john@example.com');
    });

    it('should display primary email first from multiple emails', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          emails: [
            {
              id: 'email-1',
              contactId: 'contact-1',
              email: 'john.work@example.com',
              type: 'work',
              isPrimary: false,
              createdAt: '2024-01-01',
            },
            {
              id: 'email-2',
              contactId: 'contact-1',
              email: 'john.primary@example.com',
              type: 'personal',
              isPrimary: true,
              createdAt: '2024-01-02',
            },
          ],
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      expect(screen.getByText('john.primary@example.com')).toBeInTheDocument();
    });

    it('should show "+X more" badge when multiple emails exist', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          emails: [
            {
              id: 'email-1',
              contactId: 'contact-1',
              email: 'john1@example.com',
              type: 'work',
              isPrimary: true,
              createdAt: '2024-01-01',
            },
            {
              id: 'email-2',
              contactId: 'contact-1',
              email: 'john2@example.com',
              type: 'personal',
              isPrimary: false,
              createdAt: '2024-01-02',
            },
            {
              id: 'email-3',
              contactId: 'contact-1',
              email: 'john3@example.com',
              type: 'other',
              isPrimary: false,
              createdAt: '2024-01-03',
            },
          ],
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      expect(screen.getByText('+2 more')).toBeInTheDocument();
    });

    it('should fallback to legacy email field when emails array is empty', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          email: 'legacy@example.com',
          emails: [],
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      expect(screen.getByText('legacy@example.com')).toBeInTheDocument();
    });

    it('should not display email section when no emails exist', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      expect(screen.queryByText(/mailto:/)).not.toBeInTheDocument();
    });
  });

  describe('multi-phone display', () => {
    it('should display single phone from phones array', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          phones: [
            {
              id: 'phone-1',
              contactId: 'contact-1',
              phone: '+1-555-1234',
              type: 'mobile',
              isWhatsapp: false,
              isPrimary: true,
              createdAt: '2024-01-01',
            },
          ],
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      const phoneLink = screen.getByText('+1-555-1234');
      expect(phoneLink).toBeInTheDocument();
      expect(phoneLink).toHaveAttribute('href', 'tel:+1-555-1234');
    });

    it('should display primary phone first from multiple phones', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          phones: [
            {
              id: 'phone-1',
              contactId: 'contact-1',
              phone: '+1-555-0000',
              type: 'work',
              isWhatsapp: false,
              isPrimary: false,
              createdAt: '2024-01-01',
            },
            {
              id: 'phone-2',
              contactId: 'contact-1',
              phone: '+1-555-9999',
              type: 'mobile',
              isWhatsapp: false,
              isPrimary: true,
              createdAt: '2024-01-02',
            },
          ],
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      expect(screen.getByText('+1-555-9999')).toBeInTheDocument();
    });

    it('should show "+X more" badge when multiple phones exist', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          phones: [
            {
              id: 'phone-1',
              contactId: 'contact-1',
              phone: '+1-555-1111',
              type: 'mobile',
              isWhatsapp: false,
              isPrimary: true,
              createdAt: '2024-01-01',
            },
            {
              id: 'phone-2',
              contactId: 'contact-1',
              phone: '+1-555-2222',
              type: 'work',
              isWhatsapp: false,
              isPrimary: false,
              createdAt: '2024-01-02',
            },
          ],
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      expect(screen.getByText('+1 more')).toBeInTheDocument();
    });

    it('should display WhatsApp badge when phone has WhatsApp', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          phones: [
            {
              id: 'phone-1',
              contactId: 'contact-1',
              phone: '+1-555-1234',
              type: 'mobile',
              isWhatsapp: true,
              isPrimary: true,
              createdAt: '2024-01-01',
            },
          ],
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      expect(screen.getByText('WhatsApp')).toBeInTheDocument();
    });

    it('should fallback to legacy phone field when phones array is empty', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          phone: '+1-555-0000',
          phones: [],
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      expect(screen.getByText('+1-555-0000')).toBeInTheDocument();
    });
  });

  describe('meeting IDs display', () => {
    it('should display meeting ID with platform badge', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          meetingIds: [
            {
              id: 'meet-1',
              contactId: 'contact-1',
              platform: 'zoom',
              meetingId: '123-456-789',
              isPrimary: true,
              createdAt: '2024-01-01',
            },
          ],
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      expect(screen.getByText('123-456-789')).toBeInTheDocument();
      expect(screen.getByText('zoom')).toBeInTheDocument();
    });

    it('should display primary meeting ID first', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          meetingIds: [
            {
              id: 'meet-1',
              contactId: 'contact-1',
              platform: 'zoom',
              meetingId: 'zoom-123',
              isPrimary: false,
              createdAt: '2024-01-01',
            },
            {
              id: 'meet-2',
              contactId: 'contact-1',
              platform: 'google_meet',
              meetingId: 'meet-456',
              isPrimary: true,
              createdAt: '2024-01-02',
            },
          ],
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      expect(screen.getByText('meet-456')).toBeInTheDocument();
      expect(screen.getByText('google_meet')).toBeInTheDocument();
    });

    it('should show "+X more" badge when multiple meeting IDs exist', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          meetingIds: [
            {
              id: 'meet-1',
              contactId: 'contact-1',
              platform: 'zoom',
              meetingId: 'zoom-123',
              isPrimary: true,
              createdAt: '2024-01-01',
            },
            {
              id: 'meet-2',
              contactId: 'contact-1',
              platform: 'google_meet',
              meetingId: 'meet-456',
              isPrimary: false,
              createdAt: '2024-01-02',
            },
            {
              id: 'meet-3',
              contactId: 'contact-1',
              platform: 'teams',
              meetingId: 'teams-789',
              isPrimary: false,
              createdAt: '2024-01-03',
            },
          ],
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      expect(screen.getByText('+2 more')).toBeInTheDocument();
    });

    it('should not display meeting IDs section when none exist', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      expect(
        screen.queryByText(/zoom|google_meet|teams/)
      ).not.toBeInTheDocument();
    });
  });

  describe('action buttons', () => {
    it('should render Edit, Notes, and Delete buttons when showActions is true', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      // Provide onDeleteContact to ensure Delete button is rendered
      renderWithRouter(
        <ContactList
          contacts={contacts}
          showActions={true}
          onDeleteContact={() => {}}
        />
      );

      expect(screen.getByText('Edit')).toBeInTheDocument();
      expect(screen.getByText('Notes')).toBeInTheDocument();
      expect(screen.getByText('Delete')).toBeInTheDocument();
    });

    it('should not render action buttons when showActions is false', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} showActions={false} />);

      expect(screen.queryByText('Edit')).not.toBeInTheDocument();
      expect(screen.queryByText('Notes')).not.toBeInTheDocument();
      expect(screen.queryByText('Delete')).not.toBeInTheDocument();
    });

    it('should call onEditContact when Edit button is clicked', () => {
      const mockOnEdit = vi.fn();
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(
        <ContactList
          contacts={contacts}
          onEditContact={mockOnEdit}
          showActions={true}
        />
      );

      fireEvent.click(screen.getByText('Edit'));

      expect(mockOnEdit).toHaveBeenCalledWith(contacts[0]);
    });

    it('should render Edit link when onEditContact is not provided', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} showActions={true} />);

      const editLink = screen.getByText('Edit');
      expect(editLink).toHaveAttribute('href', '/contacts/contact-1/edit');
    });

    it('should have Notes link to correct route', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} showActions={true} />);

      const notesLink = screen.getByText('Notes');
      expect(notesLink).toHaveAttribute('href', '/contacts/contact-1/notes');
    });

    it('should stop event propagation when action buttons are clicked', () => {
      const mockOnContactClick = vi.fn();
      const mockOnEdit = vi.fn();
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(
        <ContactList
          contacts={contacts}
          onContactClick={mockOnContactClick}
          onEditContact={mockOnEdit}
          showActions={true}
        />
      );

      fireEvent.click(screen.getByText('Edit'));

      expect(mockOnEdit).toHaveBeenCalled();
      expect(mockOnContactClick).not.toHaveBeenCalled();
    });
  });

  describe('delete confirmation flow', () => {
    it('should show delete confirmation dialog', () => {
      const mockOnDelete = vi.fn();
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(
        <ContactList
          contacts={contacts}
          onDeleteContact={mockOnDelete}
          showActions={true}
        />
      );

      fireEvent.click(screen.getByText('Delete'));

      expect(mockConfirmDelete).toHaveBeenCalledWith({
        itemType: 'contact',
        itemName: 'John Doe',
        onConfirm: expect.any(Function),
      });
    });

    it('should call onDeleteContact after confirmation', async () => {
      const mockOnDelete = vi.fn();
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(
        <ContactList
          contacts={contacts}
          onDeleteContact={mockOnDelete}
          showActions={true}
        />
      );

      fireEvent.click(screen.getByText('Delete'));

      await waitFor(() => {
        expect(mockOnDelete).toHaveBeenCalledWith('contact-1');
      });
    });

    it('should use "Unnamed Contact" as fallback name when name is empty', () => {
      const mockOnDelete = vi.fn();
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: '',
          lastName: '',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(
        <ContactList
          contacts={contacts}
          onDeleteContact={mockOnDelete}
          showActions={true}
        />
      );

      fireEvent.click(screen.getByText('Delete'));

      expect(mockConfirmDelete).toHaveBeenCalledWith({
        itemType: 'contact',
        itemName: 'Unnamed Contact',
        onConfirm: expect.any(Function),
      });
    });

    it('should not render delete button when onDeleteContact is not provided', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} showActions={true} />);

      expect(screen.queryByText('Delete')).not.toBeInTheDocument();
    });
  });

  describe('contact click handling', () => {
    it('should call onContactClick when contact card is clicked', () => {
      const mockOnContactClick = vi.fn();
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(
        <ContactList contacts={contacts} onContactClick={mockOnContactClick} />
      );

      // Click on the contact card (not on buttons)
      const contactCard = screen
        .getByText('John Doe')
        .closest('div')?.parentElement;
      if (contactCard) {
        fireEvent.click(contactCard);
      }

      expect(mockOnContactClick).toHaveBeenCalledWith(contacts[0]);
    });

    it('should render contact name as link to detail page', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      const nameLink = screen.getByText('John Doe');
      expect(nameLink).toHaveAttribute('href', '/contacts/contact-1');
    });
  });

  describe('styling and layout', () => {
    it('should apply hover styles to contact cards', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      const contactCard = screen
        .getByText('John Doe')
        .closest('div')?.parentElement;
      expect(contactCard).toHaveClass('hover:bg-muted/30');
    });

    it('should apply correct badge colors for email count', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          emails: [
            {
              id: '1',
              contactId: 'contact-1',
              email: 'a@ex.com',
              type: 'work',
              isPrimary: true,
              createdAt: '2024-01-01',
            },
            {
              id: '2',
              contactId: 'contact-1',
              email: 'b@ex.com',
              type: 'work',
              isPrimary: false,
              createdAt: '2024-01-02',
            },
          ],
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      const badge = screen.getByText('+1 more');
      expect(badge).toHaveClass('bg-blue-100', 'text-blue-800');
    });

    it('should apply correct badge colors for phone count', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          phones: [
            {
              id: '1',
              contactId: 'contact-1',
              phone: '123',
              type: 'mobile',
              isWhatsapp: false,
              isPrimary: true,
              createdAt: '2024-01-01',
            },
            {
              id: '2',
              contactId: 'contact-1',
              phone: '456',
              type: 'work',
              isWhatsapp: false,
              isPrimary: false,
              createdAt: '2024-01-02',
            },
          ],
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      const badge = screen.getByText('+1 more');
      expect(badge).toHaveClass('bg-green-100', 'text-green-800');
    });

    it('should apply correct badge colors for WhatsApp', () => {
      const contacts: Contact[] = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe',
          phones: [
            {
              id: '1',
              contactId: 'contact-1',
              phone: '123',
              type: 'mobile',
              isWhatsapp: true,
              isPrimary: true,
              createdAt: '2024-01-01',
            },
          ],
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ];

      renderWithRouter(<ContactList contacts={contacts} />);

      const badge = screen.getByText('WhatsApp');
      expect(badge).toHaveClass('bg-green-200', 'text-green-800');
    });
  });
});
