import React from 'react';
import { render, fireEvent, waitFor, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import ContactTable from '../ContactTable';
import { Contact } from '../../types/Contacts';

// Mock window.api
const mockLog = jest.fn();
(window as any).api = {
  log: mockLog,
  // Add other required API methods as needed
};

describe('ContactTable', () => {
  const mockContacts: Contact[] = [
    {
      id: '50b966c9-b1e3-4caf-a8b9-3bd866741106',
      user_id: 'test-user',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@example.com',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      tags: []
    }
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
    await user.type(input, 'toto@aol.com');
    
    // Simulate pressing Enter
    await user.keyboard('{Enter}');

    // Verify the update was called with correct parameters
    await waitFor(() => {
      expect(mockOnUpdateContact).toHaveBeenCalledWith(
        '50b966c9-b1e3-4caf-a8b9-3bd866741106',
        expect.objectContaining({
          email: 'toto@aol.com',
          updated_at: expect.any(String)
        })
      );
    });

    // Verify logging was called
    expect(mockLog).toHaveBeenCalledWith(
      'debug',
      expect.stringContaining('Updating email for contact')
    );
  });

  it('handles update errors correctly', async () => {
    const mockError = new Error('Update failed');
    mockOnUpdateContact.mockRejectedValueOnce({ success: false, error: mockError.message });
    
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
      expect(mockLog).toHaveBeenCalledWith(
        'error',
        expect.stringContaining('Error updating contact')
      );
    });

    // Verify error message is displayed
    expect(await screen.findByText('Failed to save')).toBeInTheDocument();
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
      {
        id: '2',
        user_id: 'test-user',
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@example.com',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        tags: []
      }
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
      {
        id: '50b966c9-b1e3-4caf-a8b9-3bd866741106',
        user_id: 'test-user',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        tags: [],
        phone: '123-456-7890'
      },
      {
        id: '2',
        user_id: 'test-user',
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@example.com',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        tags: [],
        phone: '987-654-3210'
      }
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
      {
        id: '50b966c9-b1e3-4caf-a8b9-3bd866741106',
        user_id: 'test-user',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        tags: [],
        company: 'Acme Inc'
      },
      {
        id: '2',
        user_id: 'test-user',
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@example.com',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        tags: [],
        company: 'TechCorp'
      }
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
    expect(await screen.findByText('Update handler not available')).toBeInTheDocument();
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
          email: 'blur@email.com',
          updated_at: expect.any(String)
        })
      );
    });
  });
}); 