// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkCompanyDialog Component
 * Dialog for linking a contact to a company via works_at relation.
 * Uses command palette styling with inline search results.
 */

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Building2, Loader2, Plus, Search } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../ui';
import { useToast } from '../../hooks/app/useToast';
import { logger } from '../../utils/logger';
import { searchCompanies } from '../../utils/companyAutocomplete';
import type { CompanyOption } from '../../../../types/company.types';
import { entityDirectClient, contactClient } from '../../ipc/clients';

interface LinkCompanyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contactId: string;
  onLinked: () => Promise<void>;
  /** Story 49.3 — lets the host redirect focus when the opening trigger unmounted. */
  onCloseAutoFocus?: (event: Event) => void;
  t: (key: string, options?: Record<string, unknown>) => string;
}

async function resolveCompanyId(company: CompanyOption): Promise<string> {
  if (!company.isNew) {
    return company.id;
  }

  const createResult = await entityDirectClient.create({
    type: 'Company',
    data: { name: company.name },
  });

  if (!createResult.success || !createResult.data) {
    throw new Error(createResult.error || 'Failed to create company');
  }

  return createResult.data.id;
}

async function createWorksAtRelation(
  contactId: string,
  companyId: string
): Promise<void> {
  // Use changeCompany handler which calls ContactRelationService.createWorksAtRelation
  // internally — this properly closes previous employment (is_current=false, end_date set)
  const result = await contactClient.changeCompany({
    contactId,
    companyId,
  });

  if (!result.success) {
    throw new Error(result.error || 'Failed to link company');
  }
}

/** Search result item row */
const CompanyResultItem: React.FC<{
  company: CompanyOption;
  isSelected: boolean;
  isLinking: boolean;
  onSelect: (c: CompanyOption) => void;
  createLabel: string;
  index: number;
  t: (key: string, options?: Record<string, unknown>) => string;
}> = ({ company, isSelected, isLinking, onSelect, createLabel, index, t }) => (
  <button
    onClick={() => onSelect(company)}
    disabled={isLinking}
    className={`flex items-center gap-3 w-full px-4 py-2.5 text-left cursor-pointer transition-colors ${
      isSelected ? 'bg-accent' : 'hover:bg-accent'
    }`}
    data-testid={`link-company-option-${index}`}
  >
    {company.isNew ? (
      <Plus
        className="h-4 w-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
    ) : (
      <Building2
        className="h-4 w-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
    )}
    <div className="flex-1 min-w-0">
      <div className="text-sm font-medium text-foreground truncate">
        {company.name}
      </div>
      {!company.isNew && company.domain && (
        <div className="text-xs text-muted-foreground">{company.domain}</div>
      )}
    </div>
    {company.isNew && (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
        {createLabel}
      </span>
    )}
    {!company.isNew && company.employeeCount && (
      <span className="text-xs text-muted-foreground">
        {t('contacts.contactCount', { count: company.employeeCount })}
      </span>
    )}
  </button>
);

/** Results list section */
const ResultsList: React.FC<{
  query: string;
  results: CompanyOption[];
  selectedIndex: number;
  isSearching: boolean;
  isLinking: boolean;
  createLabel: string;
  onSelect: (c: CompanyOption) => void;
  t: (key: string, options?: Record<string, unknown>) => string;
}> = ({
  query,
  results,
  selectedIndex,
  isSearching,
  isLinking,
  createLabel,
  onSelect,
  t,
}) => (
  <div className="max-h-[300px] overflow-y-auto overflow-x-hidden">
    {query.trim().length < 2 && (
      <div className="py-6 text-center text-sm text-muted-foreground">
        {t('contacts.linkToCompanyDescription')}
      </div>
    )}
    {query.trim().length >= 2 && !isSearching && results.length === 0 && (
      <div className="py-6 text-center text-sm text-muted-foreground">
        {t('commandPalette.noResultsFor', { query: query.trim() })}
      </div>
    )}
    {results.map((company, index) => (
      <CompanyResultItem
        key={company.id}
        company={company}
        isSelected={index === selectedIndex}
        isLinking={isLinking}
        onSelect={onSelect}
        createLabel={createLabel}
        index={index}
        t={t}
      />
    ))}
    {isLinking && (
      <div className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        {t('contacts.linkToCompany')}...
      </div>
    )}
  </div>
);

/** Keyboard hints footer */
const KeyboardHints: React.FC<{
  t: (key: string) => string;
}> = ({ t }) => (
  <div className="flex items-center justify-center gap-4 border-t px-3 py-2 text-xs text-muted-foreground">
    <div className="flex items-center gap-1.5">
      <kbd className="rounded border bg-muted px-1.5 py-0.5">↑↓</kbd>
      <span>{t('commandPalette.keyboard.toNavigate')}</span>
    </div>
    <div className="flex items-center gap-1.5">
      <kbd className="rounded border bg-muted px-1.5 py-0.5">↵</kbd>
      <span>{t('commandPalette.keyboard.toSelect')}</span>
    </div>
    <div className="flex items-center gap-1.5">
      <kbd className="rounded border bg-muted px-1.5 py-0.5">Esc</kbd>
      <span>{t('commandPalette.keyboard.toClose')}</span>
    </div>
  </div>
);

export const LinkCompanyDialog: React.FC<LinkCompanyDialogProps> = ({
  open,
  onOpenChange,
  contactId,
  onLinked,
  onCloseAutoFocus,
  t,
}) => {
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CompanyOption[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isLinking, setIsLinking] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset state when dialog opens/closes
  useEffect(() => {
    if (open) {
      setQuery('');
      setResults([]);
      setSelectedIndex(0);
    }
  }, [open]);

  // Debounced search
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (query.trim().length < 2) {
      setResults([]);
      return;
    }

    setIsSearching(true);
    debounceRef.current = setTimeout(async () => {
      const result = await searchCompanies(query.trim(), 8);
      const items: CompanyOption[] = [...result.companies];

      // Add "Create new" option if no exact match
      const hasExact = items.some(
        (c) => c.name.toLowerCase() === query.trim().toLowerCase()
      );
      if (!hasExact && query.trim().length >= 2) {
        items.push({
          id: `new-${Date.now()}`,
          name: query.trim(),
          isNew: true,
        });
      }

      setResults(items);
      setSelectedIndex(0);
      setIsSearching(false);
    }, 250);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  const handleSelect = useCallback(
    async (company: CompanyOption) => {
      setIsLinking(true);
      try {
        const companyId = await resolveCompanyId(company);
        await createWorksAtRelation(contactId, companyId);

        toast.success(t('contacts.companyLinkedSuccess'));
        onOpenChange(false);
        await onLinked();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        logger.error('Failed to link contact to company', {
          contactId,
          companyName: company.name,
          error: message,
        });
        toast.error(t('contacts.companyLinkFailed'));
      } finally {
        setIsLinking(false);
      }
    },
    [contactId, t, onOpenChange, onLinked, toast]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((i) => Math.min(i + 1, results.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === 'Enter' && results.length > 0) {
        e.preventDefault();
        handleSelect(results[selectedIndex]);
      }
    },
    [results, selectedIndex, handleSelect]
  );

  const createLabel = t('common.create');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="p-0 gap-0 max-w-xl overflow-hidden rounded-xl bg-background! backdrop-blur-xl border border-border/50 shadow-2xl [&>button]:hidden top-[20%] translate-y-0"
        overlayClassName="bg-black/20 backdrop-blur-[2px]"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          inputRef.current?.focus();
        }}
        onCloseAutoFocus={onCloseAutoFocus}
        aria-modal="true"
        data-testid="link-company-dialog"
      >
        <DialogTitle className="sr-only">
          {t('contacts.linkToCompany')}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {t('contacts.linkToCompanyDescription')}
        </DialogDescription>

        {/* Search input — command palette style */}
        <div className="flex items-center border-b px-3">
          <Search
            className="mr-2 h-4 w-4 shrink-0 opacity-50"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t('contacts.searchOrEnterCompany')}
            className="flex h-11 w-full rounded-md bg-transparent py-3 text-sm outline-none border-none focus:ring-0 focus:outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 caret-foreground"
            disabled={isLinking}
            data-testid="link-company-search-input"
          />
          {isSearching && (
            <Loader2
              className="ml-2 h-4 w-4 animate-spin opacity-50"
              aria-hidden="true"
            />
          )}
        </div>

        <ResultsList
          query={query}
          results={results}
          selectedIndex={selectedIndex}
          isSearching={isSearching}
          isLinking={isLinking}
          createLabel={createLabel}
          onSelect={handleSelect}
          t={t}
        />

        <KeyboardHints t={t} />
      </DialogContent>
    </Dialog>
  );
};
