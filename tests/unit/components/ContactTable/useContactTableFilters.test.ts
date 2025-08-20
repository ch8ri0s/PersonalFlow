import { renderHook, act } from '@testing-library/react';
import { useContactTableFilters } from '../../../../src/renderer/src/components/ContactTable/hooks/useContactTableFilters';
import type { Contact } from '../../../../src/renderer/src/types/contacts';

// Mock contacts for testing
const mockContacts: Contact[] = [
  {
    id: '1',
    first_name: 'John',
    last_name: 'Doe',
    user_id: 'user1',
    created_at: '2023-01-01T00:00:00Z',
    updated_at: '2023-01-01T00:00:00Z',
    company: 'Acme Corp',
    tags: ['client', 'important'],
  },
  {
    id: '2',
    first_name: 'Jane',
    last_name: 'Smith',
    user_id: 'user1',
    created_at: '2023-01-02T00:00:00Z',
    updated_at: '2023-01-02T00:00:00Z',
    company: 'Tech Inc',
    tags: ['prospect'],
  },
  {
    id: '3',
    first_name: 'Bob',
    last_name: 'Johnson',
    user_id: 'user1',
    created_at: '2023-01-03T00:00:00Z',
    updated_at: '2023-01-03T00:00:00Z',
    company: 'Acme Corp',
    tags: ['client', 'partner'],
  },
];

describe('useContactTableFilters', () => {
  it('should initialize with empty filters', () => {
    const { result } = renderHook(() =>
      useContactTableFilters({ contacts: mockContacts })
    );

    expect(result.current.selectedTags).toEqual([]);
    expect(result.current.selectedCompanies).toEqual([]);
    expect(result.current.hasActiveFilters).toBe(false);
    expect(result.current.activeFilterCount).toBe(0);
  });

  it('should extract available tags and companies', () => {
    const { result } = renderHook(() =>
      useContactTableFilters({ contacts: mockContacts })
    );

    expect(result.current.availableTags).toEqual([
      'client',
      'important',
      'partner',
      'prospect',
    ]);
    expect(result.current.availableCompanies).toEqual([
      'Acme Corp',
      'Tech Inc',
    ]);
  });

  it('should toggle tag selection correctly', () => {
    const { result } = renderHook(() =>
      useContactTableFilters({ contacts: mockContacts })
    );

    // Select a tag
    act(() => {
      result.current.toggleTag('client');
    });

    expect(result.current.selectedTags).toEqual(['client']);
    expect(result.current.hasActiveFilters).toBe(true);
    expect(result.current.activeFilterCount).toBe(1);

    // Deselect the tag
    act(() => {
      result.current.toggleTag('client');
    });

    expect(result.current.selectedTags).toEqual([]);
    expect(result.current.hasActiveFilters).toBe(false);
    expect(result.current.activeFilterCount).toBe(0);
  });

  it('should toggle company selection correctly', () => {
    const { result } = renderHook(() =>
      useContactTableFilters({ contacts: mockContacts })
    );

    // Select a company
    act(() => {
      result.current.toggleCompany('Acme Corp');
    });

    expect(result.current.selectedCompanies).toEqual(['Acme Corp']);
    expect(result.current.hasActiveFilters).toBe(true);
    expect(result.current.activeFilterCount).toBe(1);

    // Select another company
    act(() => {
      result.current.toggleCompany('Tech Inc');
    });

    expect(result.current.selectedCompanies).toEqual(['Acme Corp', 'Tech Inc']);
    expect(result.current.activeFilterCount).toBe(2);
  });

  it('should apply tag filters correctly', () => {
    const { result } = renderHook(() =>
      useContactTableFilters({ contacts: mockContacts })
    );

    // Filter by 'client' tag
    act(() => {
      result.current.toggleTag('client');
    });

    const filtered = result.current.applyFilters(mockContacts);
    expect(filtered).toHaveLength(2); // John Doe and Bob Johnson have 'client' tag
    expect(filtered.map((c) => c.id)).toEqual(['1', '3']);
  });

  it('should apply company filters correctly', () => {
    const { result } = renderHook(() =>
      useContactTableFilters({ contacts: mockContacts })
    );

    // Filter by 'Tech Inc' company
    act(() => {
      result.current.toggleCompany('Tech Inc');
    });

    const filtered = result.current.applyFilters(mockContacts);
    expect(filtered).toHaveLength(1); // Only Jane Smith works at Tech Inc
    expect(filtered[0].id).toBe('2');
  });

  it('should apply multiple filters correctly', () => {
    const { result } = renderHook(() =>
      useContactTableFilters({ contacts: mockContacts })
    );

    // Filter by 'client' tag AND 'Acme Corp' company
    act(() => {
      result.current.toggleTag('client');
      result.current.toggleCompany('Acme Corp');
    });

    const filtered = result.current.applyFilters(mockContacts);
    expect(filtered).toHaveLength(2); // John Doe and Bob Johnson (both have 'client' tag and work at Acme Corp)
    expect(filtered.map((c) => c.id)).toEqual(['1', '3']);
  });

  it('should handle contacts without tags or companies', () => {
    const contactsWithMissing: Contact[] = [
      ...mockContacts,
      {
        id: '4',
        first_name: 'Alice',
        last_name: 'Williams',
        user_id: 'user1',
        created_at: '2023-01-04T00:00:00Z',
        updated_at: '2023-01-04T00:00:00Z',
        // No company or tags
      },
    ];

    const { result } = renderHook(() =>
      useContactTableFilters({ contacts: contactsWithMissing })
    );

    // Filter by tag - Alice should be excluded
    act(() => {
      result.current.toggleTag('client');
    });

    const tagFiltered = result.current.applyFilters(contactsWithMissing);
    expect(tagFiltered).toHaveLength(2);
    expect(tagFiltered.map((c) => c.id)).toEqual(['1', '3']);

    // Clear tag filter and apply company filter - Alice should be excluded
    act(() => {
      result.current.toggleTag('client'); // Deselect
      result.current.toggleCompany('Acme Corp');
    });

    const companyFiltered = result.current.applyFilters(contactsWithMissing);
    expect(companyFiltered).toHaveLength(2);
    expect(companyFiltered.map((c) => c.id)).toEqual(['1', '3']);
  });

  it('should clear all filters correctly', () => {
    const { result } = renderHook(() =>
      useContactTableFilters({ contacts: mockContacts })
    );

    // Select some filters
    act(() => {
      result.current.toggleTag('client');
      result.current.toggleTag('prospect');
      result.current.toggleCompany('Acme Corp');
    });

    expect(result.current.selectedTags).toHaveLength(2);
    expect(result.current.selectedCompanies).toHaveLength(1);
    expect(result.current.activeFilterCount).toBe(3);

    // Clear all filters
    act(() => {
      result.current.clearFilters();
    });

    expect(result.current.selectedTags).toEqual([]);
    expect(result.current.selectedCompanies).toEqual([]);
    expect(result.current.hasActiveFilters).toBe(false);
    expect(result.current.activeFilterCount).toBe(0);
  });
});
