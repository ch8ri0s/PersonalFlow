// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback, useMemo } from 'react';
import { Search, X } from 'lucide-react';
import { Input, Button } from '../../../ui';
import { cn } from '../../../utils/cn';
import { useTranslation } from '../../../hooks';

interface SettingsSearchProps {
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

/**
 * Optimized search input component for settings with clear functionality
 * Provides consistent search experience across settings with performance optimizations
 */
export const SettingsSearch: React.FC<SettingsSearchProps> = ({
  value,
  onValueChange,
  placeholder,
  className,
}) => {
  const { tSettings, tAccessibility } = useTranslation();
  const effectivePlaceholder = placeholder ?? tSettings('searchPlaceholder');
  // Memoize handlers to prevent unnecessary re-renders
  const handleChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      onValueChange(event.target.value);
    },
    [onValueChange]
  );

  const handleClear = useCallback(() => {
    onValueChange('');
  }, [onValueChange]);

  // Memoize class computation
  const containerClassName = useMemo(
    () => cn('relative flex items-center', className),
    [className]
  );

  // Memoize clear button visibility to prevent unnecessary DOM updates
  const showClearButton = useMemo(() => Boolean(value), [value]);

  return (
    <div className={containerClassName} data-testid="settings-search">
      <Search
        className="absolute left-3 h-4 w-4 text-muted-foreground pointer-events-none"
        data-testid="search-icon"
        aria-hidden="true"
      />
      <Input
        type="search"
        role="searchbox"
        value={value}
        onChange={handleChange}
        placeholder={effectivePlaceholder}
        aria-label={tAccessibility('searchSettings')}
        className="pl-10 pr-10"
        autoComplete="off"
        data-testid="settings-search-input"
      />
      {showClearButton && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleClear}
          className="absolute right-1 h-8 w-8 p-0 hover:bg-transparent"
          data-testid="clear-search"
          aria-label={tAccessibility('clearSearch')}
        >
          <X className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
};

export default React.memo(SettingsSearch);
