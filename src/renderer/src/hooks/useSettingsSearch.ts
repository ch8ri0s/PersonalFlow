import { useState, useMemo } from 'react';

interface SettingsItem {
  id: string;
  title: string;
  description?: string;
  keywords?: string[];
  tabId: string;
}

/**
 * Hook for searching through settings items
 * Provides efficient searching across settings with debouncing
 */
export const useSettingsSearch = (settingsItems: SettingsItem[]) => {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredItems = useMemo(() => {
    if (!searchQuery.trim()) {
      return settingsItems;
    }

    const query = searchQuery.toLowerCase().trim();
    
    return settingsItems.filter(item => {
      // Search in title
      if (item.title.toLowerCase().includes(query)) {
        return true;
      }
      
      // Search in description
      if (item.description?.toLowerCase().includes(query)) {
        return true;
      }
      
      // Search in keywords
      if (item.keywords?.some(keyword => keyword.toLowerCase().includes(query))) {
        return true;
      }
      
      return false;
    });
  }, [settingsItems, searchQuery]);

  const hasResults = filteredItems.length > 0;
  const activeTabIds = useMemo(
    () => [...new Set(filteredItems.map(item => item.tabId))],
    [filteredItems]
  );

  return {
    searchQuery,
    setSearchQuery,
    filteredItems,
    hasResults,
    activeTabIds,
    isSearching: searchQuery.trim().length > 0,
  };
};

export default useSettingsSearch;