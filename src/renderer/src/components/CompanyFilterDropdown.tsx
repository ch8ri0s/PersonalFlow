// SPDX-License-Identifier: EUPL-1.2
/**
 * CompanyFilterDropdown - Filter contacts by company
 * Uses Popover with CompanyAutocomplete for company selection
 */

/* eslint-disable max-lines-per-function */
/* Component with full a11y support requires additional lines */

import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, X, ChevronDown, AlertCircle } from 'lucide-react';
import { Button, Popover, PopoverContent, PopoverTrigger, Input } from '../ui';
import { useCompanies } from '../hooks';
import { Company } from '../types/entities';
import { cn } from '../utils/cn';

interface CompanyFilterDropdownProps {
  /** Currently selected company ID */
  value: string | null;
  /** Callback when company selection changes */
  onChange: (companyId: string | null, companyName?: string) => void;
  /** Placeholder text */
  placeholder?: string;
  /** Additional class names */
  className?: string;
  /** Data test ID */
  'data-testid'?: string;
}

export const CompanyFilterDropdown: React.FC<CompanyFilterDropdownProps> = ({
  value,
  onChange,
  placeholder,
  className,
  'data-testid': dataTestId = 'company-filter-dropdown',
}) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const {
    data: companiesData,
    loading,
    error,
  } = useCompanies(undefined, undefined, { limit: 10000 });
  // Handle null data from useCompanies hook - provide empty array fallback
  // Memoize to prevent useEffect dependency issues
  const companies = useMemo(() => companiesData ?? [], [companiesData]);
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);

  // Use translated placeholder with fallback
  const displayPlaceholder =
    placeholder || t('contacts.filterByCompany', 'Filter by company...');

  // Find selected company when value changes
  useEffect(() => {
    if (value && companies.length > 0) {
      const found = companies.find((c: Company) => c.id === value);
      setSelectedCompany(found || null);
    } else {
      setSelectedCompany(null);
    }
  }, [value, companies]);

  // Filter companies based on search
  const filteredCompanies = companies.filter((company: Company) =>
    company.name?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSelect = useCallback(
    (company: Company) => {
      onChange(company.id, company.name);
      setSelectedCompany(company);
      setIsOpen(false);
      setSearchQuery('');
    },
    [onChange]
  );

  const handleClear = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      onChange(null);
      setSelectedCompany(null);
      setSearchQuery('');
    },
    [onChange]
  );

  return (
    <div
      className={cn('flex items-center gap-2', className)}
      data-testid={dataTestId}
    >
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger
          className={cn(
            'inline-flex items-center justify-between gap-2 rounded-md border border-transparent bg-transparent px-3 py-2 text-sm',
            'hover:bg-accent hover:text-accent-foreground',
            'focus-visible:outline-none focus-visible:bg-[var(--surface-subtle)]',
            'min-w-[200px] h-9',
            selectedCompany && 'border-primary',
            error && 'border-destructive'
          )}
          aria-label={
            selectedCompany
              ? t('accessibility.companyFilterSelected', {
                  defaultValue: `Company filter: ${selectedCompany.name}`,
                  name: selectedCompany.name,
                })
              : displayPlaceholder
          }
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          data-testid={`${dataTestId}-trigger`}
        >
          <div className="flex items-center gap-2">
            <Building2
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <span
              className={cn(
                'truncate max-w-[150px]',
                !selectedCompany && 'text-muted-foreground'
              )}
            >
              {selectedCompany?.name || displayPlaceholder}
            </span>
          </div>
          <ChevronDown
            className="h-4 w-4 text-muted-foreground"
            aria-hidden="true"
          />
        </PopoverTrigger>
        <PopoverContent
          className="w-[280px] p-2"
          align="start"
          data-testid={`${dataTestId}-content`}
        >
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('companies.searchCompanies', 'Search companies...')}
            className="mb-2"
            autoFocus
            aria-label={t('companies.searchCompanies', 'Search companies')}
            data-testid={`${dataTestId}-search`}
          />
          <div
            className="max-h-[200px] overflow-y-auto"
            role="listbox"
            aria-label={t('companies.companyOptions', 'Company options')}
          >
            {error ? (
              <div
                className="flex items-center gap-2 text-center py-4 text-destructive text-sm"
                role="alert"
              >
                <AlertCircle className="h-4 w-4" aria-hidden="true" />
                {t(
                  'companies.errorLoadingCompanies',
                  'Error loading companies'
                )}
              </div>
            ) : loading ? (
              <div
                className="text-center py-4 text-muted-foreground text-sm"
                role="status"
                aria-live="polite"
              >
                {t('common.loading', 'Loading...')}
              </div>
            ) : filteredCompanies.length === 0 ? (
              <div className="text-center py-4 text-muted-foreground text-sm">
                {searchQuery
                  ? t('companies.noCompaniesFound', 'No companies found')
                  : t(
                      'companies.noCompaniesAvailable',
                      'No companies available'
                    )}
              </div>
            ) : (
              <div className="space-y-1">
                {filteredCompanies.map((company: Company) => (
                  <button
                    key={company.id}
                    type="button"
                    role="option"
                    aria-selected={company.id === value}
                    onClick={() => handleSelect(company)}
                    className={cn(
                      'w-full text-left px-3 py-2 rounded-md text-sm',
                      'hover:bg-accent hover:text-accent-foreground',
                      'focus:bg-accent focus:text-accent-foreground focus:outline-none',
                      company.id === value && 'bg-accent'
                    )}
                    data-testid={`${dataTestId}-option-${company.id}`}
                  >
                    <div className="flex items-center gap-2">
                      <Building2
                        className="h-4 w-4 text-muted-foreground flex-shrink-0"
                        aria-hidden="true"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="font-medium truncate">
                          {company.name}
                        </div>
                        {company.industry && (
                          <div className="text-xs text-muted-foreground truncate">
                            {company.industry}
                          </div>
                        )}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </PopoverContent>
      </Popover>

      {selectedCompany && (
        <Button
          variant="ghost"
          size="sm"
          onClick={handleClear}
          className="h-8 px-2"
          aria-label={t('common.clearFilter', 'Clear filter')}
          data-testid={`${dataTestId}-clear`}
        >
          <X className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">
            {t('common.clearFilter', 'Clear filter')}
          </span>
        </Button>
      )}
    </div>
  );
};
