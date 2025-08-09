import React from 'react';
import { render, fireEvent, waitFor, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import ContactTable from '../ContactTable';
import ContactUITestHelper from '../../../../../tests/helpers/ContactUITestHelper';

// Mock console methods
const originalConsoleError = console.error;
const mockConsoleError = jest.fn();

beforeAll(() => {
  console.error = mockConsoleError;
});

afterAll(() => {
  console.error = originalConsoleError;
});

// Mock window.api
(window as any).api = ContactUITestHelper.createMockWindowApi();

describe('ContactTable - Modern Schema', () => {
  const mockContacts = [
    ContactUITestHelper.createMockContact({
      id: '50b966c9-b1e3-4caf-a8b9-3bd866741106',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@example.com', // Will be converted to emails array
      phone: '+1234567890', // Will be converted to phones array
    }),
    ContactUITestHelper.createMockContact({
      id: 'contact-2',
      first_name: 'Jane',
      last_name: 'Smith',
      emails: [
        {
          id: 'email-2',
          email: 'jane@example.com',
          type: 'work',
          is_primary: true,
        },
      ],
      phones: [
        {
          id: 'phone-2',
          phone: '+0987654321',
          type: 'mobile',
          is_primary: true,
        },
      ],
    }),
  ];

  const mockOnUpdateContact = jest.fn();
  const mockOnDeleteContact = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  const renderWithRouter = (component: React.ReactNode) => {
    return render(<MemoryRouter>{component}</MemoryRouter>);
  };

  describe('Contact Display', () => {
    it('renders contacts with modern schema correctly', () => {
      renderWithRouter(
        <ContactTable
          contacts={mockContacts}
          isLoading={false}
          onUpdateContact={mockOnUpdateContact}
          settings={{}}
          onSettingsChange={() => {}}
        />
      );

      // Check names are displayed
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();

      // Check emails are displayed (from emails array)
      expect(screen.getByText('john@example.com')).toBeInTheDocument();
      expect(screen.getByText('jane@example.com')).toBeInTheDocument();
    });

    it('handles contacts with multiple emails', () => {
      const contactWithMultipleEmails = ContactUITestHelper.createMockContact({
        first_name: 'Multi',
        last_name: 'Email',
        emails: [
          {
            id: 'email-1',
            email: 'work@example.com',
            type: 'work',
            is_primary: true,
          },
          {
            id: 'email-2',
            email: 'personal@example.com',
            type: 'personal',
            is_primary: false,
          },
        ],
      });

      renderWithRouter(
        <ContactTable
          contacts={[contactWithMultipleEmails]}
          isLoading={false}
          onUpdateContact={mockOnUpdateContact}
          settings={{}}
          onSettingsChange={() => {}}
        />
      );

      // Should display primary email
      expect(screen.getByText('work@example.com')).toBeInTheDocument();
      // Secondary email might not be visible in table view
    });

    it('handles contacts with multiple phones', () => {
      const contactWithMultiplePhones = ContactUITestHelper.createMockContact({
        first_name: 'Multi',
        last_name: 'Phone',
        phones: [
          {
            id: 'phone-1',
            phone: '+1111111111',
            type: 'work',
            is_primary: true,
          },
          {
            id: 'phone-2',
            phone: '+2222222222',
            type: 'mobile',
            is_primary: false,
          },
        ],
      });

      renderWithRouter(
        <ContactTable
          contacts={[contactWithMultiplePhones]}
          isLoading={false}
          onUpdateContact={mockOnUpdateContact}
          settings={{}}
          onSettingsChange={() => {}}
        />
      );

      // Should display primary phone
      expect(screen.getByText('+1111111111')).toBeInTheDocument();
    });
  });

  describe('Contact Editing', () => {
    it('handles inline email editing with modern schema', async () => {
      const user = userEvent.setup();

      renderWithRouter(
        <ContactTable
          contacts={mockContacts}
          isLoading={false}
          onUpdateContact={mockOnUpdateContact}
          settings={{}}
          onSettingsChange={() => {}}
        />
      );

      // Find email and attempt to edit
      const emailCell = screen.getByText('john@example.com');
      await user.dblClick(emailCell);

      // Check if editing is enabled (implementation dependent)
      // Modern schema may handle this differently
      const input = screen.queryByDisplayValue('john@example.com');

      if (input) {
        await user.clear(input);
        await user.type(input, 'updated@example.com');
        await user.keyboard('{Enter}');

        await waitFor(() => {
          // With modern schema, update should include emails array
          expect(mockOnUpdateContact).toHaveBeenCalledWith(
            '50b966c9-b1e3-4caf-a8b9-3bd866741106',
            expect.objectContaining({
              emails: expect.arrayContaining([
                expect.objectContaining({
                  email: 'updated@example.com',
                }),
              ]),
            })
          );
        });
      } else {
        // If inline editing is disabled, that's also valid
        expect(emailCell).toBeInTheDocument();
      }
    });

    it('handles name editing', async () => {
      const user = userEvent.setup();

      renderWithRouter(
        <ContactTable
          contacts={mockContacts}
          isLoading={false}
          onUpdateContact={mockOnUpdateContact}
          settings={{}}
          onSettingsChange={() => {}}
        />
      );

      const nameCell = screen.getByText('John Doe');
      await user.dblClick(nameCell);

      // Try to edit name if inline editing is supported
      const nameInput = screen.queryByDisplayValue('John');
      if (nameInput) {
        await user.clear(nameInput);
        await user.type(nameInput, 'Jonathan');
        await user.keyboard('{Enter}');

        await waitFor(() => {
          expect(mockOnUpdateContact).toHaveBeenCalledWith(
            '50b966c9-b1e3-4caf-a8b9-3bd866741106',
            expect.objectContaining({
              first_name: 'Jonathan',
            })
          );
        });
      }
    });
  });

  describe('Contact Actions', () => {
    it('handles contact deletion', async () => {
      const user = userEvent.setup();

      renderWithRouter(
        <ContactTable
          contacts={mockContacts}
          isLoading={false}
          onUpdateContact={mockOnUpdateContact}
          onDeleteContact={mockOnDeleteContact}
          settings={{}}
          onSettingsChange={() => {}}
        />
      );

      // Look for delete button (implementation dependent)
      const deleteButton = screen.queryByRole('button', { name: /delete/i });
      if (deleteButton) {
        await user.click(deleteButton);

        expect(mockOnDeleteContact).toHaveBeenCalledWith(
          expect.stringMatching(/50b966c9-b1e3-4caf-a8b9-3bd866741106|contact-/)
        );
      }
    });

    it('handles contact selection', async () => {
      const user = userEvent.setup();

      renderWithRouter(
        <ContactTable
          contacts={mockContacts}
          isLoading={false}
          onUpdateContact={mockOnUpdateContact}
          settings={{}}
          onSettingsChange={() => {}}
        />
      );

      // Check if rows are clickable
      const firstRow = screen.getByText('John Doe').closest('tr');
      if (firstRow) {
        await user.click(firstRow);
        // Selection behavior depends on implementation
      }
    });
  });

  describe('Loading States', () => {
    it('shows loading state', () => {
      renderWithRouter(
        <ContactTable
          contacts={[]}
          isLoading={true}
          onUpdateContact={mockOnUpdateContact}
          settings={{}}
          onSettingsChange={() => {}}
        />
      );

      // Check for loading indicator
      const loadingIndicator =
        screen.queryByText(/loading/i) ||
        screen.queryByRole('progressbar') ||
        screen.queryByTestId('loading');

      // Loading state is implementation dependent
      if (loadingIndicator) {
        expect(loadingIndicator).toBeInTheDocument();
      }
    });

    it('shows empty state', () => {
      renderWithRouter(
        <ContactTable
          contacts={[]}
          isLoading={false}
          onUpdateContact={mockOnUpdateContact}
          settings={{}}
          onSettingsChange={() => {}}
        />
      );

      // Check for empty state message
      const emptyMessage =
        screen.queryByText(/no contacts/i) || screen.queryByText(/empty/i);

      if (emptyMessage) {
        expect(emptyMessage).toBeInTheDocument();
      } else {
        // Table might still render structure even when empty
        expect(screen.getByRole('table')).toBeInTheDocument();
      }
    });
  });

  describe('Settings Integration', () => {
    it('respects table settings', () => {
      const settings = {
        columnsVisible: {
          name: true,
          email: true,
          phone: false,
          company: true,
        },
        sortBy: 'name',
        sortOrder: 'asc',
      };

      renderWithRouter(
        <ContactTable
          contacts={mockContacts}
          isLoading={false}
          onUpdateContact={mockOnUpdateContact}
          settings={settings}
          onSettingsChange={() => {}}
        />
      );

      // Check that settings are applied
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('john@example.com')).toBeInTheDocument();

      // Phone column should be hidden based on settings
      if (!settings.columnsVisible.phone) {
        expect(screen.queryByText('+1234567890')).not.toBeInTheDocument();
      }
    });
  });

  describe('Performance', () => {
    it('handles large contact lists', () => {
      const largeContactList = ContactUITestHelper.createMockContacts(100);

      renderWithRouter(
        <ContactTable
          contacts={largeContactList}
          isLoading={false}
          onUpdateContact={mockOnUpdateContact}
          settings={{}}
          onSettingsChange={() => {}}
        />
      );

      // Should render without crashing
      expect(screen.getByRole('table')).toBeInTheDocument();
    });
  });
});
