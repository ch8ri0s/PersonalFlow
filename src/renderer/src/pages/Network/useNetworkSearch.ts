// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useRef } from 'react';
import { performEntitySearch } from './helpers/searchHelper';

type SearchEntity = { id: string; name: string; type: string };

interface UseNetworkSearchProps {
  tNetwork: (key: string) => string;
}

export function useNetworkSearch({ tNetwork }: UseNetworkSearchProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SearchEntity[]>([]);
  const [showResults, setShowResults] = useState(false);
  const debounceRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!searchQuery) {
      setResults([]);
      setShowResults(false);
      return;
    }

    setSearching(true);

    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
    }

    debounceRef.current = window.setTimeout(async () => {
      const searchResults = await performEntitySearch(searchQuery, tNetwork);
      setResults(searchResults);
      setShowResults(searchResults.length > 0);
      setSearching(false);
    }, 250);

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tNetwork is a stable translation function
  }, [searchQuery]);

  return {
    searchQuery,
    setSearchQuery,
    searching,
    results,
    showResults,
    setShowResults,
  };
}
