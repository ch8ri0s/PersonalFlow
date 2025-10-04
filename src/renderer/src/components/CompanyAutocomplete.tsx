import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Building2, ChevronDown, Loader2, AlertCircle } from 'lucide-react';
import {
  searchCompanies,
  extractCompanyFromDomain,
  getCompanySuggestionsFromEmails,
  validateCompanyName,
  CompanySearcher
} from '../utils/companyAutocomplete';
import type { CompanyOption } from '../../../types/company.types';
import { logger } from '../utils/logger';

interface CompanyAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  emails?: string[];
  className?: string;
  placeholder?: string;
}

export const CompanyAutocomplete: React.FC<CompanyAutocompleteProps> = ({
  value,
  onChange,
  emails = [],
  className = '',
  placeholder = 'Company name'
}) => {
  const [options, setOptions] = useState<CompanyOption[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searcherRef = useRef(new CompanySearcher(300));

  // Handle company search
  const handleSearch = useCallback(async (query: string) => {
    if (query.trim().length < 2) {
      setOptions([]);
      setShowDropdown(false);
      setError(null);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const result = await searcherRef.current.searchDebounced(query, 10);

      // Check for errors from backend
      if (result.error) {
        setError(result.error);
        logger.warn('Company search returned error', { error: result.error, query });
      }

      // Add domain-based suggestions from emails
      const domainSuggestions = getCompanySuggestionsFromEmails(emails);
      const domainOptions: CompanyOption[] = domainSuggestions
        .filter(name => name.toLowerCase().includes(query.toLowerCase()))
        .map(name => ({
          id: `domain-${name}`,
          name,
          isNew: true
        }));

      // Combine API results with domain suggestions and add "create new" option
      const allOptions = [
        ...result.companies,
        ...domainOptions,
        // Add "create new" option if query doesn't match existing options
        ...(result.companies.some(c => c.name.toLowerCase() === query.toLowerCase()) ? [] : [{
          id: `new-${Date.now()}`,
          name: query.trim(),
          isNew: true
        }])
      ];

      setOptions(allOptions);
      setShowDropdown(allOptions.length > 0 || !!result.error);
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      setError(errorMsg);
      logger.error('Company search failed', { error: errorMsg, query });
      setOptions([]);
      setShowDropdown(true); // Show dropdown to display error
    } finally {
      setIsLoading(false);
    }
  }, [emails]);

  // Handle input change
  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    onChange(newValue);
    handleSearch(newValue);
  }, [onChange, handleSearch]);

  // Handle option selection
  const handleOptionSelect = useCallback((option: CompanyOption) => {
    onChange(option.name);
    setShowDropdown(false);
    setOptions([]);
    
    logger.debug('Company option selected', {
      option,
      isNew: option.isNew
    });
  }, [onChange]);

  // Handle input focus
  const handleFocus = useCallback(() => {
    if (value.trim()) {
      handleSearch(value);
    }
  }, [value, handleSearch]);

  // Handle input blur
  const handleBlur = useCallback((e: React.FocusEvent) => {
    // Delay hiding dropdown to allow for option clicks
    setTimeout(() => {
      if (!dropdownRef.current?.contains(document.activeElement)) {
        setShowDropdown(false);
      }
    }, 150);
  }, []);

  // Handle click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        inputRef.current && 
        !inputRef.current.contains(event.target as Node) &&
        dropdownRef.current && 
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
        setOptions([]);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Auto-suggest from emails when component mounts
  useEffect(() => {
    if (!value && emails.length > 0) {
      const suggestions = getCompanySuggestionsFromEmails(emails);
      if (suggestions.length === 1) {
        // Auto-fill if there's only one suggestion
        onChange(suggestions[0]);
        logger.debug('Auto-filled company from email domain', { 
          company: suggestions[0],
          emails 
        });
      }
    }
  }, [value, emails, onChange]);

  return (
    <div className={`relative ${className}`}>
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={handleInputChange}
          onFocus={handleFocus}
          onBlur={handleBlur}
          className="w-full rounded-lg bg-background/50 border border-border focus:border-blue-primary px-3 py-2 text-sm outline-none transition text-foreground placeholder-muted-foreground pr-10"
          placeholder={placeholder}
        />
        <div className="absolute right-3 top-1/2 transform -translate-y-1/2 flex items-center gap-1">
          {isLoading && <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />}
          <ChevronDown className="w-4 h-4 text-zinc-400" />
        </div>
      </div>

      {/* Dropdown */}
      {showDropdown && (options.length > 0 || error) && (
        <div
          ref={dropdownRef}
          className="absolute z-50 w-full mt-1 bg-background border border-border rounded-lg shadow-lg max-h-60 overflow-y-auto"
        >
          {error && (
            <div className="px-3 py-2 text-sm text-red-600 dark:text-red-400 flex items-center gap-2 border-b border-zinc-100 dark:border-zinc-700">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {options.map((option, index) => (
            <button
              key={option.id || index}
              onClick={() => handleOptionSelect(option)}
              className="w-full px-3 py-2 text-left hover:bg-zinc-50 dark:hover:bg-zinc-700/50 transition text-sm border-b border-zinc-100 dark:border-zinc-700 last:border-b-0"
            >
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <div className="font-medium text-zinc-800 dark:text-zinc-200">
                    {option.name}
                  </div>
                  {!option.isNew && (
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                      {option.domain && `${option.domain} • `}
                      {option.employeeCount && (
                        option.employeeCount === 1
                          ? '1 employee'
                          : `${option.employeeCount.toLocaleString()} employees`
                      )}
                    </div>
                  )}
                </div>
                {option.isNew && (
                  <div className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">
                    Create new
                  </div>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};