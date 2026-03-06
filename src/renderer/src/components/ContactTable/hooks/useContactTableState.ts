// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { Contact } from '../../../types/contacts';

interface UseContactTableStateProps {
  contacts: Contact[];
  defaultSortField?: string;
  defaultSortDirection?: 'asc' | 'desc';
  defaultItemsPerPage?: number;
}

interface UseContactTableStateReturn {
  // Pagination
  currentPage: number;
  itemsPerPage: number;
  totalPages: number;
  paginatedContacts: Contact[];
  setCurrentPage: (page: number) => void;
  setItemsPerPage: (items: number) => void;

  // Selection
  selectedContactIds: string[];
  isAllSelected: boolean;
  toggleRowSelection: (contactId: string) => void;
  toggleSelectAll: () => void;
  clearSelection: () => void;

  // Sorting
  sortField: string;
  sortDirection: 'asc' | 'desc';
  setSortField: (field: string) => void;
  setSortDirection: (direction: 'asc' | 'desc') => void;
  toggleSort: (field: string) => void;

  // Search
  searchValue: string;
  setSearchValue: (value: string) => void;

  // Filtered and sorted data
  processedContacts: Contact[];
}

export const useContactTableState = ({
  contacts,
  defaultSortField = 'last_name',
  defaultSortDirection = 'asc',
  defaultItemsPerPage = 25,
}: UseContactTableStateProps): UseContactTableStateReturn => {
  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(defaultItemsPerPage);

  // Selection state
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);

  // Sorting state
  const [sortField, setSortField] = useState(defaultSortField);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>(
    defaultSortDirection
  );

  // Search state
  const [searchValue, setSearchValue] = useState('');
  const [debouncedSearchValue, setDebouncedSearchValue] = useState('');
  const debounceRef = useRef<number | undefined>(undefined);

  // Debounce search input
  useEffect(() => {
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
    }

    debounceRef.current = window.setTimeout(() => {
      setDebouncedSearchValue(searchValue);
    }, 250);

    return () => {
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, [searchValue]);

  // Filter and sort contacts
  const processedContacts = useMemo(() => {
    let filtered = [...contacts];

    // Apply search filter using debounced value
    if (debouncedSearchValue) {
      const searchLower = debouncedSearchValue.toLowerCase();
      filtered = filtered.filter((contact) => {
        // Contact type uses camelCase - firstName, lastName
        const firstName = (
          typeof contact.firstName === 'string' ? contact.firstName : ''
        ).toLowerCase();
        const lastName = (
          typeof contact.lastName === 'string' ? contact.lastName : ''
        ).toLowerCase();
        const company = (
          typeof contact.company === 'string' ? contact.company : ''
        ).toLowerCase();
        const email = contact.emails?.[0]?.email?.toLowerCase() || '';
        const phone = contact.phones?.[0]?.phone || '';

        return (
          firstName.includes(searchLower) ||
          lastName.includes(searchLower) ||
          company.includes(searchLower) ||
          email.includes(searchLower) ||
          phone.includes(searchLower)
        );
      });
    }

    // Apply sorting
    filtered.sort((a, b) => {
      let aValue: string = '';
      let bValue: string = '';

      switch (sortField) {
        case 'first_name':
        case 'firstName':
          aValue = typeof a.firstName === 'string' ? a.firstName : '';
          bValue = typeof b.firstName === 'string' ? b.firstName : '';
          break;
        case 'email':
          aValue = a.emails?.[0]?.email || '';
          bValue = b.emails?.[0]?.email || '';
          break;
        case 'phone':
          aValue = a.phones?.[0]?.phone || '';
          bValue = b.phones?.[0]?.phone || '';
          break;
        case 'company':
          aValue = typeof a.company === 'string' ? a.company : '';
          bValue = typeof b.company === 'string' ? b.company : '';
          break;
        case 'last_name':
        case 'lastName':
        default:
          aValue = typeof a.lastName === 'string' ? a.lastName : '';
          bValue = typeof b.lastName === 'string' ? b.lastName : '';
      }

      const aLower = aValue.toLowerCase();
      const bLower = bValue.toLowerCase();

      if (sortDirection === 'asc') {
        return aLower > bLower ? 1 : aLower < bLower ? -1 : 0;
      } else {
        return aLower < bLower ? 1 : aLower > bLower ? -1 : 0;
      }
    });

    return filtered;
  }, [contacts, debouncedSearchValue, sortField, sortDirection]);

  // Calculate pagination
  const totalPages = Math.ceil(processedContacts.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = Math.min(
    startIndex + itemsPerPage,
    processedContacts.length
  );
  const paginatedContacts = processedContacts.slice(startIndex, endIndex);

  // Selection helpers
  const isAllSelected = useMemo(() => {
    return (
      selectedContactIds.length === processedContacts.length &&
      processedContacts.length > 0
    );
  }, [selectedContactIds, processedContacts]);

  const toggleRowSelection = useCallback((contactId: string) => {
    setSelectedContactIds((prev) => {
      if (prev.includes(contactId)) {
        return prev.filter((id) => id !== contactId);
      } else {
        return [...prev, contactId];
      }
    });
  }, []);

  const toggleSelectAll = useCallback(() => {
    if (isAllSelected) {
      setSelectedContactIds([]);
    } else {
      setSelectedContactIds(processedContacts.map((c) => c.id));
    }
  }, [isAllSelected, processedContacts]);

  const clearSelection = useCallback(() => {
    setSelectedContactIds([]);
  }, []);

  // Sorting helpers
  const toggleSort = useCallback(
    (field: string) => {
      if (sortField === field) {
        setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortField(field);
        setSortDirection('asc');
      }
    },
    [sortField]
  );

  // Update items per page handler
  const handleSetItemsPerPage = useCallback((items: number) => {
    setItemsPerPage(items);
    setCurrentPage(1); // Reset to first page when changing items per page
  }, []);

  return {
    // Pagination
    currentPage,
    itemsPerPage,
    totalPages,
    paginatedContacts,
    setCurrentPage,
    setItemsPerPage: handleSetItemsPerPage,

    // Selection
    selectedContactIds,
    isAllSelected,
    toggleRowSelection,
    toggleSelectAll,
    clearSelection,

    // Sorting
    sortField,
    sortDirection,
    setSortField,
    setSortDirection,
    toggleSort,

    // Search
    searchValue,
    setSearchValue,

    // Processed data
    processedContacts,
  };
};
