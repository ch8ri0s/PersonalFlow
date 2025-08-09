import React from 'react';
import { render, fireEvent, waitFor, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import ContactTable from '../ContactTable';
import { ContactUITestHelper } from '../../../../../tests/helpers/ContactUITestHelper';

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

describe('ContactTable', () => {
  const mockContacts = [
    ContactUITestHelper.createMockContact({
      id: '50b966c9-b1e3-4caf-a8b9-3bd866741106',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@example.com' // Will be converted to emails array
    })
  ];

  const mockOnUpdateContact = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  const renderWithRouter = (component: React.ReactNode) => {
    return render(
      <MemoryRouter>
        {component}
      </MemoryRouter>
    );
  };

  it('renders contacts correctly', () => {
    renderWithRouter(
      <ContactTable
        contacts={mockContacts}
        isLoading={false}
        onUpdateContact={mockOnUpdateContact}
        settings={{}}
        onSettingsChange={() => {}}
      />
    );

    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.getByText('john@example.com')).toBeInTheDocument();
  });

  it('handles contact update correctly', async () => {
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

    // Find the email cell and double-click to edit
    const emailCell = screen.getByText('john@example.com');
    await user.dblClick(emailCell);

    // Get the input that appears and change its value
    // Use a more specific selector to avoid conflicts with search input
    const input = screen.getByDisplayValue('john@example.com');
    await user.clear(input);
    await user.type(input, 'new@email.com');
    
    // Simulate pressing Enter
    await user.keyboard('{Enter}');

    // Verify the update was called with correct parameters
    // Component now uses modern schema for both display and updates
    await waitFor(() => {
      expect(mockOnUpdateContact).toHaveBeenCalledWith(
        '50b966c9-b1e3-4caf-a8b9-3bd866741106',
        expect.objectContaining({
          emails: expect.arrayContaining([
            expect.objectContaining({
              email: 'new@email.com',
              is_primary: true
            })
          ]),
          updated_at: expect.any(String)
        })
      );
    });
  });

  it('handles update errors correctly', async () => {
    // Mock the actual update function to fail
    const mockOnUpdateContact = jest.fn().mockResolvedValueOnce({ 
      success: false, 
      error: 'Update failed' 
    });
    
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

    // Find and edit the email cell
    const emailCell = screen.getByText('john@example.com');
    await user.dblClick(emailCell);
    
    const input = screen.getByDisplayValue('john@example.com');
    await user.clear(input);
    await user.type(input, 'bad@email.com');
    await user.keyboard('{Enter}');

    // Verify error was logged
    await waitFor(() => {
      expect(mockConsoleError).toHaveBeenCalledWith(
        'Error updating contact field',
        expect.objectContaining({
          columnId: 'email',
          contactId: '50b966c9-b1e3-4caf-a8b9-3bd866741106',
          error: 'Update failed'
        })
      );
    });

    // Verify error message is displayed
    expect(await screen.findByText('Update failed')).toBeInTheDocument();
  });

  it('handles empty value validation', async () => {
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

    // Find and edit the email cell
    const emailCell = screen.getByText('john@example.com');
    await user.dblClick(emailCell);
    
    const input = screen.getByDisplayValue('john@example.com');
    await user.clear(input);
    await user.keyboard('{Enter}');

    // Verify validation error is displayed
    expect(await screen.findByText('Value cannot be empty')).toBeInTheDocument();
    
    // Verify update was not called
    expect(mockOnUpdateContact).not.toHaveBeenCalled();
  });

  it('handles escape key to cancel edit', async () => {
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

    // Find and edit the email cell
    const emailCell = screen.getByText('john@example.com');
    await user.dblClick(emailCell);
    
    const input = screen.getByDisplayValue('john@example.com');
    await user.clear(input);
    await user.type(input, 'cancelled@email.com');
    await user.keyboard('{Escape}');

    // Verify the original value is restored
    expect(screen.getByText('john@example.com')).toBeInTheDocument();
    
    // Verify update was not called
    expect(mockOnUpdateContact).not.toHaveBeenCalled();
  });

  it('displays loading state correctly', () => {
    renderWithRouter(
      <ContactTable
        contacts={[]}
        isLoading={true}
        onUpdateContact={mockOnUpdateContact}
        settings={{}}
        onSettingsChange={() => {}}
      />
    );

    expect(screen.getByText('Loading contacts...')).toBeInTheDocument();
  });

  it('displays error state correctly', () => {
    const errorMessage = 'Failed to load contacts';
    
    renderWithRouter(
      <ContactTable
        contacts={[]}
        isLoading={false}
        error={errorMessage}
        onUpdateContact={mockOnUpdateContact}
        settings={{}}
        onSettingsChange={() => {}}
      />
    );

    expect(screen.getByText(errorMessage)).toBeInTheDocument();
  });

  it('handles search filtering', async () => {
    const user = userEvent.setup();
    const contacts = [
      ...mockContacts,
      ContactUITestHelper.createMockContact({
        id: '2',
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@example.com'
      })
    ];

    renderWithRouter(
      <ContactTable
        contacts={contacts}
        isLoading={false}
        onUpdateContact={mockOnUpdateContact}
        settings={{}}
        onSettingsChange={() => {}}
      />
    );

    const searchInput = screen.getByPlaceholderText('Search contacts...');
    await user.type(searchInput, 'Jane');

    expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    expect(screen.queryByText('John Doe')).not.toBeInTheDocument();
  });

  it('handles search filtering with phone number', async () => {
    const user = userEvent.setup();
    const contacts = [
      ContactUITestHelper.createMockContact({
        id: '50b966c9-b1e3-4caf-a8b9-3bd866741106',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        phone: '123-456-7890'
      }),
      ContactUITestHelper.createMockContact({
        id: '2',
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@example.com',
        phone: '987-654-3210'
      })
    ];

    renderWithRouter(
      <ContactTable
        contacts={contacts}
        isLoading={false}
        onUpdateContact={mockOnUpdateContact}
        settings={{}}
        onSettingsChange={() => {}}
      />
    );

    const searchInput = screen.getByPlaceholderText('Search contacts...');
    await user.type(searchInput, '987');

    expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    expect(screen.queryByText('John Doe')).not.toBeInTheDocument();
  });

  it('handles search filtering with company name', async () => {
    const user = userEvent.setup();
    const contacts = [
      ContactUITestHelper.createMockContact({
        id: '50b966c9-b1e3-4caf-a8b9-3bd866741106',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        company: 'Acme Inc'
      }),
      ContactUITestHelper.createMockContact({
        id: '2',
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@example.com',
        company: 'TechCorp'
      })
    ];

    renderWithRouter(
      <ContactTable
        contacts={contacts}
        isLoading={false}
        onUpdateContact={mockOnUpdateContact}
        settings={{}}
        onSettingsChange={() => {}}
      />
    );

    const searchInput = screen.getByPlaceholderText('Search contacts...');
    await user.type(searchInput, 'Tech');

    expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    expect(screen.queryByText('John Doe')).not.toBeInTheDocument();
  });

  it('handles retry on error', async () => {
    const onRetry = jest.fn();
    const errorMessage = 'Failed to load contacts';
    
    renderWithRouter(
      <ContactTable
        contacts={[]}
        isLoading={false}
        error={errorMessage}
        onRetry={onRetry}
        onUpdateContact={mockOnUpdateContact}
        settings={{}}
        onSettingsChange={() => {}}
      />
    );

    const retryButton = screen.getByRole('button', { name: /retry/i });
    fireEvent.click(retryButton);

    expect(onRetry).toHaveBeenCalled();
  });

  it('handles update without onUpdateContact handler', async () => {
    const user = userEvent.setup();
    
    renderWithRouter(
      <ContactTable
        contacts={mockContacts}
        isLoading={false}
        settings={{}}
        onSettingsChange={() => {}}
      />
    );

    // Find and edit the email cell
    const emailCell = screen.getByText('john@example.com');
    await user.dblClick(emailCell);
    
    const input = screen.getByDisplayValue('john@example.com');
    await user.clear(input);
    await user.type(input, 'new@email.com');
    await user.keyboard('{Enter}');

    // Verify error message is displayed
    expect(await screen.findByText('No update handler available')).toBeInTheDocument();
  });

  it('handles blur event during edit', async () => {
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

    // Find and edit the email cell
    const emailCell = screen.getByText('john@example.com');
    await user.dblClick(emailCell);
    
    const input = screen.getByDisplayValue('john@example.com');
    await user.clear(input);
    await user.type(input, 'blur@email.com');
    
    // Click outside to trigger blur
    await user.click(document.body);

    // Verify the update was called
    await waitFor(() => {
      expect(mockOnUpdateContact).toHaveBeenCalledWith(
        '50b966c9-b1e3-4caf-a8b9-3bd866741106',
        expect.objectContaining({
          emails: expect.arrayContaining([
            expect.objectContaining({
              email: 'blur@email.com',
              is_primary: true
            })
          ]),
          updated_at: expect.any(String)
        })
      );
    });
  });
}); 