import { renderHook, act } from '@testing-library/react';
import { useContactTableState } from '../../../../src/renderer/src/components/ContactTable/hooks/useContactTableState';
import type { Contact } from '../../../../src/renderer/src/types/contacts';

// Mock contacts for testing
const mockContacts: Contact[] = [
  {
    id: '1',
    firstName: 'John',
    lastName: 'Doe',
    first_name: 'John',
    last_name: 'Doe',
    user_id: 'user1',
    created_at: '2023-01-01T00:00:00Z',
    updated_at: '2023-01-01T00:00:00Z',
    createdAt: '2023-01-01T00:00:00Z',
    updatedAt: '2023-01-01T00:00:00Z',
    emails: [
      {
        id: 'e1',
        contactId: '1',
        contact_id: '1',
        email: 'john@test.com',
        type: 'work',
        isPrimary: true,
        is_primary: true,
        createdAt: '2023-01-01T00:00:00Z',
        created_at: '2023-01-01T00:00:00Z',
      },
    ],
    phones: [
      {
        id: 'p1',
        contactId: '1',
        contact_id: '1',
        phone: '555-1234',
        type: 'work',
        isPrimary: true,
        is_primary: true,
        isWhatsapp: false,
        is_whatsapp: false,
        createdAt: '2023-01-01T00:00:00Z',
        created_at: '2023-01-01T00:00:00Z',
      },
    ],
    company: 'Acme Corp',
  },
  {
    id: '2',
    firstName: 'Jane',
    lastName: 'Smith',
    first_name: 'Jane',
    last_name: 'Smith',
    user_id: 'user1',
    created_at: '2023-01-02T00:00:00Z',
    updated_at: '2023-01-02T00:00:00Z',
    createdAt: '2023-01-02T00:00:00Z',
    updatedAt: '2023-01-02T00:00:00Z',
    emails: [
      {
        id: 'e2',
        contactId: '2',
        contact_id: '2',
        email: 'jane@test.com',
        type: 'work',
        isPrimary: true,
        is_primary: true,
        createdAt: '2023-01-02T00:00:00Z',
        created_at: '2023-01-02T00:00:00Z',
      },
    ],
    phones: [
      {
        id: 'p2',
        contactId: '2',
        contact_id: '2',
        phone: '555-5678',
        type: 'work',
        isPrimary: true,
        is_primary: true,
        isWhatsapp: false,
        is_whatsapp: false,
        createdAt: '2023-01-02T00:00:00Z',
        created_at: '2023-01-02T00:00:00Z',
      },
    ],
    company: 'Tech Inc',
  },
  {
    id: '3',
    firstName: 'Bob',
    lastName: 'Johnson',
    first_name: 'Bob',
    last_name: 'Johnson',
    user_id: 'user1',
    created_at: '2023-01-03T00:00:00Z',
    updated_at: '2023-01-03T00:00:00Z',
    createdAt: '2023-01-03T00:00:00Z',
    updatedAt: '2023-01-03T00:00:00Z',
    emails: [
      {
        id: 'e3',
        contactId: '3',
        contact_id: '3',
        email: 'bob@test.com',
        type: 'work',
        isPrimary: true,
        is_primary: true,
        createdAt: '2023-01-03T00:00:00Z',
        created_at: '2023-01-03T00:00:00Z',
      },
    ],
    phones: [
      {
        id: 'p3',
        contactId: '3',
        contact_id: '3',
        phone: '555-9999',
        type: 'work',
        isPrimary: true,
        is_primary: true,
        isWhatsapp: false,
        is_whatsapp: false,
        createdAt: '2023-01-03T00:00:00Z',
        created_at: '2023-01-03T00:00:00Z',
      },
    ],
  },
];

describe('useContactTableState', () => {
  it('should initialize with default values', () => {
    const { result } = renderHook(() =>
      useContactTableState({ contacts: mockContacts })
    );

    expect(result.current.currentPage).toBe(1);
    expect(result.current.itemsPerPage).toBe(25);
    expect(result.current.sortField).toBe('last_name');
    expect(result.current.sortDirection).toBe('asc');
    expect(result.current.searchValue).toBe('');
    expect(result.current.selectedContactIds).toEqual([]);
  });

  it('should process and paginate contacts correctly', () => {
    const { result } = renderHook(() =>
      useContactTableState({
        contacts: mockContacts,
        defaultItemsPerPage: 2,
      })
    );

    expect(result.current.processedContacts).toHaveLength(3);
    expect(result.current.paginatedContacts).toHaveLength(2); // First page
    expect(result.current.totalPages).toBe(2);
  });

  it('should filter contacts by search value', async () => {
    const { result } = renderHook(() =>
      useContactTableState({ contacts: mockContacts })
    );

    act(() => {
      result.current.setSearchValue('john');
    });

    // Wait for debounce timeout (250ms + buffer)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });

    expect(result.current.processedContacts).toHaveLength(2); // John Doe and Bob Johnson
    expect(result.current.processedContacts[0].firstName).toBe('John');
    expect(result.current.processedContacts[1].firstName).toBe('Bob');
  });

  it('should sort contacts correctly', () => {
    const { result } = renderHook(() =>
      useContactTableState({ contacts: mockContacts })
    );

    // Default sort by last_name asc: Doe, Johnson, Smith
    expect(result.current.processedContacts[0].lastName).toBe('Doe');
    expect(result.current.processedContacts[1].lastName).toBe('Johnson');
    expect(result.current.processedContacts[2].lastName).toBe('Smith');

    act(() => {
      result.current.toggleSort('first_name');
    });

    // Sort by first_name asc: Bob, Jane, John
    expect(result.current.processedContacts[0].firstName).toBe('Bob');
    expect(result.current.processedContacts[1].firstName).toBe('Jane');
    expect(result.current.processedContacts[2].firstName).toBe('John');

    act(() => {
      result.current.toggleSort('first_name'); // Toggle to desc
    });

    // Sort by first_name desc: John, Jane, Bob
    expect(result.current.processedContacts[0].firstName).toBe('John');
    expect(result.current.processedContacts[1].firstName).toBe('Jane');
    expect(result.current.processedContacts[2].firstName).toBe('Bob');
  });

  it('should handle row selection correctly', () => {
    const { result } = renderHook(() =>
      useContactTableState({ contacts: mockContacts })
    );

    // Select first contact
    act(() => {
      result.current.toggleRowSelection('1');
    });

    expect(result.current.selectedContactIds).toEqual(['1']);
    expect(result.current.isAllSelected).toBe(false);

    // Select all contacts
    act(() => {
      result.current.toggleSelectAll();
    });

    expect(result.current.selectedContactIds).toEqual(
      expect.arrayContaining(['1', '2', '3'])
    );
    expect(result.current.isAllSelected).toBe(true);

    // Deselect all
    act(() => {
      result.current.toggleSelectAll();
    });

    expect(result.current.selectedContactIds).toEqual([]);
    expect(result.current.isAllSelected).toBe(false);
  });

  it('should handle pagination correctly', () => {
    const { result } = renderHook(() =>
      useContactTableState({
        contacts: mockContacts,
        defaultItemsPerPage: 2,
      })
    );

    expect(result.current.currentPage).toBe(1);
    expect(result.current.paginatedContacts).toHaveLength(2);

    // Go to page 2
    act(() => {
      result.current.setCurrentPage(2);
    });

    expect(result.current.currentPage).toBe(2);
    expect(result.current.paginatedContacts).toHaveLength(1); // Last contact

    // Change items per page
    act(() => {
      result.current.setItemsPerPage(5);
    });

    expect(result.current.currentPage).toBe(1); // Should reset to page 1
    expect(result.current.paginatedContacts).toHaveLength(3); // All contacts fit on one page
  });

  it('should clear selection when clearSelection is called', () => {
    const { result } = renderHook(() =>
      useContactTableState({ contacts: mockContacts })
    );

    // Select some contacts
    act(() => {
      result.current.toggleRowSelection('1');
      result.current.toggleRowSelection('2');
    });

    expect(result.current.selectedContactIds).toEqual(['1', '2']);

    // Clear selection
    act(() => {
      result.current.clearSelection();
    });

    expect(result.current.selectedContactIds).toEqual([]);
  });
});
