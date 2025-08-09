import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ContactNotesTab } from '../ContactNotesTab';
import type { Contact, Note } from '../../../types/contacts';

// Mock the API
const mockApi = {
  invoke: jest.fn(),
};

Object.defineProperty(window, 'api', {
  value: mockApi,
  writable: true,
});

// Mock react-hot-toast
jest.mock('react-hot-toast', () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
  },
}));

describe('ContactNotesTab', () => {
  const mockContact: Contact = {
    id: 'test-id',
    first_name: 'John',
    last_name: 'Doe',
    user_id: 'user-123',
    created_at: '2023-01-01T00:00:00Z',
    updated_at: '2023-01-01T00:00:00Z',
  } as any;

  const mockNotes: Note[] = [
    {
      id: 'note-1',
      contact_id: 'test-id',
      content: 'First note content',
      created_at: '2024-01-01T10:00:00Z',
    },
    {
      id: 'note-2',
      contact_id: 'test-id',
      content: 'Second note content',
      created_at: '2024-01-02T10:00:00Z',
    },
  ] as any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockApi.invoke.mockImplementation((channel: string, ...args: any[]) => {
      if (channel === 'note:getByContactId') {
        return Promise.resolve(mockNotes);
      }
      if (channel === 'note:create') {
        const newNote = {
          id: 'new-note-id',
          contact_id: args[0].contact_id,
          content: args[0].content,
          created_at: args[0].created_at,
        };
        return Promise.resolve({ success: true, data: newNote });
      }
      if (channel === 'note:update') {
        return Promise.resolve({ success: true });
      }
      if (channel === 'note:delete') {
        return Promise.resolve({ success: true });
      }
      return Promise.resolve({ success: true });
    });
  });

  it('should render notes list', async () => {
    render(<ContactNotesTab contact={mockContact} />);

    await waitFor(() => {
      expect(screen.getByText('First note content')).toBeInTheDocument();
      expect(screen.getByText('Second note content')).toBeInTheDocument();
    });
  });

  it('should display add note form', () => {
    render(<ContactNotesTab contact={mockContact} />);

    expect(screen.getByPlaceholderText(/add a new note/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /add note/i })
    ).toBeInTheDocument();
  });

  it('should handle adding a new note', async () => {
    render(<ContactNotesTab contact={mockContact} />);

    const textarea = screen.getByPlaceholderText(/add a new note/i);
    const addButton = screen.getByRole('button', { name: /add note/i });

    fireEvent.change(textarea, { target: { value: 'New note content' } });
    fireEvent.click(addButton);

    await waitFor(() => {
      expect(mockApi.invoke).toHaveBeenCalledWith('note:create', {
        contact_id: 'test-id',
        content: 'New note content',
        created_at: expect.any(String),
      });
    });

    // Textarea should be cleared after adding
    expect(textarea).toHaveValue('');
  });

  it('should not add empty notes', () => {
    render(<ContactNotesTab contact={mockContact} />);

    const addButton = screen.getByRole('button', { name: /add note/i });
    fireEvent.click(addButton);

    expect(mockApi.invoke).not.toHaveBeenCalledWith(
      'note:create',
      expect.anything()
    );
  });

  it('should handle note editing', async () => {
    render(<ContactNotesTab contact={mockContact} />);

    await waitFor(() => {
      expect(screen.getByText('First note content')).toBeInTheDocument();
    });

    // Find and click edit button for first note
    const editButtons = screen.getAllByRole('button', { name: /edit/i });
    fireEvent.click(editButtons[0]);

    // Should show edit form
    const editTextarea = screen.getByDisplayValue('First note content');
    expect(editTextarea).toBeInTheDocument();

    // Update note content
    fireEvent.change(editTextarea, {
      target: { value: 'Updated note content' },
    });

    const saveButton = screen.getByRole('button', { name: /save/i });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mockApi.invoke).toHaveBeenCalledWith('note:update', 'note-1', {
        content: 'Updated note content',
      });
    });
  });

  it('should handle note deletion', async () => {
    render(<ContactNotesTab contact={mockContact} />);

    await waitFor(() => {
      expect(screen.getByText('First note content')).toBeInTheDocument();
    });

    // Find and click delete button for first note
    const deleteButtons = screen.getAllByRole('button', { name: /delete/i });
    fireEvent.click(deleteButtons[0]);

    await waitFor(() => {
      expect(mockApi.invoke).toHaveBeenCalledWith('note:delete', 'note-1');
    });
  });

  it('should cancel editing when cancel button is clicked', async () => {
    render(<ContactNotesTab contact={mockContact} />);

    await waitFor(() => {
      expect(screen.getByText('First note content')).toBeInTheDocument();
    });

    // Start editing
    const editButtons = screen.getAllByRole('button', { name: /edit/i });
    fireEvent.click(editButtons[0]);

    // Cancel editing
    const cancelButton = screen.getByRole('button', { name: /cancel/i });
    fireEvent.click(cancelButton);

    // Should return to view mode
    expect(screen.getByText('First note content')).toBeInTheDocument();
    expect(
      screen.queryByDisplayValue('First note content')
    ).not.toBeInTheDocument();
  });

  it('should format note dates correctly', async () => {
    render(<ContactNotesTab contact={mockContact} />);

    await waitFor(() => {
      expect(screen.getByText('First note content')).toBeInTheDocument();
    });

    // Check that dates are displayed in a formatted way
    expect(screen.getByText(/1\/1\/2024/)).toBeInTheDocument(); // First note
    expect(screen.getByText(/1\/2\/2024/)).toBeInTheDocument(); // Second note
  });

  it('should show empty state when no notes exist', async () => {
    mockApi.invoke.mockImplementation((channel: string) => {
      if (channel === 'note:getByContactId') {
        return Promise.resolve([]);
      }
      return Promise.resolve({ success: true });
    });

    render(<ContactNotesTab contact={mockContact} />);

    await waitFor(() => {
      expect(screen.getByText(/no notes yet/i)).toBeInTheDocument();
    });
  });

  it('should handle API errors gracefully', async () => {
    mockApi.invoke.mockImplementation((channel: string) => {
      if (channel === 'note:getByContactId') {
        return Promise.reject(new Error('Failed to fetch notes'));
      }
      return Promise.resolve({ success: true });
    });

    render(<ContactNotesTab contact={mockContact} />);

    await waitFor(() => {
      expect(screen.getByText(/failed to load notes/i)).toBeInTheDocument();
    });
  });

  it('should handle add note API error', async () => {
    mockApi.invoke.mockImplementation((channel: string) => {
      if (channel === 'note:getByContactId') {
        return Promise.resolve([]);
      }
      if (channel === 'note:create') {
        return Promise.resolve({
          success: false,
          error: 'Failed to save note',
        });
      }
      return Promise.resolve({ success: true });
    });

    render(<ContactNotesTab contact={mockContact} />);

    const textarea = screen.getByPlaceholderText(/add a new note/i);
    const addButton = screen.getByRole('button', { name: /add note/i });

    fireEvent.change(textarea, { target: { value: 'New note content' } });
    fireEvent.click(addButton);

    await waitFor(() => {
      expect(mockApi.invoke).toHaveBeenCalledWith(
        'note:create',
        expect.anything()
      );
    });

    // Note should not be cleared from textarea on error
    expect(textarea).toHaveValue('New note content');
  });
});
