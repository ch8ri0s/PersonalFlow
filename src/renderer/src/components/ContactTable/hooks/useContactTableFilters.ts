// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback, useMemo } from 'react';
import { Contact } from '../../../types/contacts';

interface UseContactTableFiltersProps {
  contacts: Contact[];
}

interface UseContactTableFiltersReturn {
  // Filter values
  selectedTags: string[];
  selectedCompanies: string[];

  // Available options
  availableTags: string[];
  availableCompanies: string[];

  // Filter actions
  toggleTag: (tag: string) => void;
  toggleCompany: (company: string) => void;
  clearFilters: () => void;

  // Filter application
  applyFilters: (contacts: Contact[]) => Contact[];
  hasActiveFilters: boolean;
  activeFilterCount: number;
}

export const useContactTableFilters = ({
  contacts,
}: UseContactTableFiltersProps): UseContactTableFiltersReturn => {
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedCompanies, setSelectedCompanies] = useState<string[]>([]);

  // Extract unique tags and companies from contacts
  const { availableTags, availableCompanies } = useMemo(() => {
    const tagsSet = new Set<string>();
    const companiesSet = new Set<string>();

    contacts.forEach((contact) => {
      // Extract tags
      if (contact.tags && Array.isArray(contact.tags)) {
        contact.tags.forEach((tag) => tagsSet.add(tag));
      }

      // Extract companies
      if (contact.company) {
        companiesSet.add(contact.company);
      }
    });

    return {
      availableTags: Array.from(tagsSet).sort(),
      availableCompanies: Array.from(companiesSet).sort(),
    };
  }, [contacts]);

  // Toggle tag selection
  const toggleTag = useCallback((tag: string) => {
    setSelectedTags((prev) => {
      if (prev.includes(tag)) {
        return prev.filter((t) => t !== tag);
      } else {
        return [...prev, tag];
      }
    });
  }, []);

  // Toggle company selection
  const toggleCompany = useCallback((company: string) => {
    setSelectedCompanies((prev) => {
      if (prev.includes(company)) {
        return prev.filter((c) => c !== company);
      } else {
        return [...prev, company];
      }
    });
  }, []);

  // Clear all filters
  const clearFilters = useCallback(() => {
    setSelectedTags([]);
    setSelectedCompanies([]);
  }, []);

  // Apply filters to contacts
  const applyFilters = useCallback(
    (contactsToFilter: Contact[]): Contact[] => {
      let filtered = [...contactsToFilter];

      // Apply tag filter
      if (selectedTags.length > 0) {
        filtered = filtered.filter((contact) => {
          if (!contact.tags || contact.tags.length === 0) {
            return false;
          }
          return selectedTags.some((tag) => contact.tags?.includes(tag));
        });
      }

      // Apply company filter
      if (selectedCompanies.length > 0) {
        filtered = filtered.filter((contact) => {
          if (!contact.company) {
            return false;
          }
          return selectedCompanies.includes(contact.company);
        });
      }

      return filtered;
    },
    [selectedTags, selectedCompanies]
  );

  // Check if any filters are active
  const hasActiveFilters = useMemo(() => {
    return selectedTags.length > 0 || selectedCompanies.length > 0;
  }, [selectedTags, selectedCompanies]);

  // Count active filters
  const activeFilterCount = useMemo(() => {
    return selectedTags.length + selectedCompanies.length;
  }, [selectedTags, selectedCompanies]);

  return {
    // Filter values
    selectedTags,
    selectedCompanies,

    // Available options
    availableTags,
    availableCompanies,

    // Filter actions
    toggleTag,
    toggleCompany,
    clearFilters,

    // Filter application
    applyFilters,
    hasActiveFilters,
    activeFilterCount,
  };
};
