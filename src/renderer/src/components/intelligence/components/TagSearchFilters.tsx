// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Search, Plus } from 'lucide-react';
import { Button, Input } from '../../ui';
import { useTranslation } from '../../../hooks/useTranslation';

interface TagSearchFiltersProps {
  searchQuery: string;
  filterCategory: string;
  customTagInput: string;
  allowCustomTags: boolean;
  onSearchChange: (query: string) => void;
  onFilterChange: (category: string) => void;
  onCustomTagInputChange: (value: string) => void;
  onCreateCustomTag: () => void;
}

export const TagSearchFilters: React.FC<TagSearchFiltersProps> = ({
  searchQuery,
  filterCategory,
  customTagInput,
  allowCustomTags,
  onSearchChange,
  onFilterChange,
  onCustomTagInputChange,
  onCreateCustomTag,
}) => {
  const { tIntelligence, tCommon } = useTranslation();

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="h-4 w-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder={tIntelligence('tagging.searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="pl-9"
          />
        </div>
        <select
          value={filterCategory}
          onChange={(e) => onFilterChange(e.target.value)}
          className="px-3 py-2 border border-transparent rounded-md bg-transparent text-sm focus:outline-none focus:bg-[var(--surface-subtle)]"
        >
          <option value="all">{tIntelligence('tagging.allCategories')}</option>
          <option value="skill">{tIntelligence('tagging.skills')}</option>
          <option value="industry">{tIntelligence('tagging.industry')}</option>
          <option value="role">{tIntelligence('tagging.role')}</option>
          <option value="interest">{tIntelligence('tagging.interest')}</option>
          <option value="relationship">
            {tIntelligence('tagging.relationship')}
          </option>
        </select>
      </div>

      {allowCustomTags && (
        <div className="flex gap-2">
          <Input
            placeholder={tIntelligence('tagging.createCustomPlaceholder')}
            value={customTagInput}
            onChange={(e) => onCustomTagInputChange(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && onCreateCustomTag()}
          />
          <Button
            onClick={onCreateCustomTag}
            disabled={!customTagInput.trim()}
            size="sm"
            aria-label={tCommon('create')}
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
};
