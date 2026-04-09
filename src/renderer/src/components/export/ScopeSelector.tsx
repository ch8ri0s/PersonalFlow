// SPDX-License-Identifier: EUPL-1.2
/**
 * ScopeSelector — Radio group for selecting which contacts to export.
 * Story 10.2: Extracted from ExportDialogViews to satisfy max-lines rule.
 */
import React from 'react';
import { RadioGroup, RadioGroupItem, Label } from '../../ui';
import { useTranslation } from '../../hooks';
import { cn } from '../../utils/cn';
import type { ExportScope } from './useExportScope';

export interface ScopeSelectorProps {
  scope: ExportScope;
  onChange: (s: ExportScope) => void;
  availability: { all: boolean; filtered: boolean; selected: boolean };
  counts: { all: number; filtered: number; selected: number };
  /**
   * Optional inline hint rendered under the "Current Filter" row. Used to
   * surface known limitations (e.g. the company-filter dropdown isn't applied
   * to the exported set). Story 10.2 P5.
   */
  filteredHint?: string | null;
}

interface ScopeOption {
  value: ExportScope;
  labelKey: string;
  fallback: string;
  count: number;
  available: boolean;
}

export const ScopeSelector: React.FC<ScopeSelectorProps> = ({
  scope,
  onChange,
  availability,
  counts,
  filteredHint,
}) => {
  const { t } = useTranslation();

  const options: ScopeOption[] = [
    {
      value: 'all',
      labelKey: 'export.scopeAll',
      fallback: 'All Contacts',
      count: counts.all,
      available: availability.all,
    },
    {
      value: 'filtered',
      labelKey: 'export.scopeFiltered',
      fallback: 'Current Filter',
      count: counts.filtered,
      available: availability.filtered,
    },
    {
      value: 'selected',
      labelKey: 'export.scopeSelected',
      fallback: 'Selected Contacts',
      count: counts.selected,
      available: availability.selected,
    },
  ];

  const visibleOptions = options.filter((o) => o.available);
  if (visibleOptions.length === 0) return null;

  const scopeLabel = t('export.scopeLabel', {
    defaultValue: 'Contacts to Export',
  });

  return (
    <div data-testid="export-scope-selector">
      <Label className="mb-2 block font-medium">{scopeLabel}</Label>
      <RadioGroup
        value={scope}
        onValueChange={(v: string) => onChange(v as ExportScope)}
        className="space-y-2"
        aria-label={scopeLabel}
      >
        {visibleOptions.map((opt) => (
          <div key={opt.value}>
            <div
              className={cn(
                'flex items-center space-x-3 rounded-lg border p-3 cursor-pointer transition-colors',
                scope === opt.value
                  ? 'border-primary bg-primary/5'
                  : 'border-border hover:border-primary/50'
              )}
              onClick={() => onChange(opt.value)}
              data-testid={`export-scope-${opt.value}`}
            >
              <RadioGroupItem
                value={opt.value}
                id={`export-scope-${opt.value}`}
              />
              <Label
                htmlFor={`export-scope-${opt.value}`}
                className="cursor-pointer font-medium flex-1"
              >
                {t(opt.labelKey, { defaultValue: opt.fallback })}
              </Label>
              <span
                className="text-sm text-muted-foreground tabular-nums"
                data-testid={`export-scope-${opt.value}-count`}
              >
                {opt.count}
              </span>
            </div>
            {opt.value === 'filtered' && filteredHint && (
              <p
                className="text-xs text-muted-foreground mt-1 ml-3"
                data-testid="export-scope-filtered-hint"
              >
                {filteredHint}
              </p>
            )}
          </div>
        ))}
      </RadioGroup>
    </div>
  );
};
