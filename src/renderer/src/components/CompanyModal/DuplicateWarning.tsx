// SPDX-License-Identifier: EUPL-1.2
/**
 * DuplicateWarning Component
 * Story 1.5: Create Company Entity
 * Task 3.3: Display inline warning when potential duplicate found
 */

import React from 'react';
import { AlertTriangle, Building2, CheckCircle } from 'lucide-react';
import { Button } from '../../ui';
import type { DuplicateMatch } from '../../hooks/companies/useCompanyDuplicateCheck';

interface DuplicateWarningProps {
  duplicates: DuplicateMatch[];
  onUseExisting: (company: DuplicateMatch['company']) => void;
  onCreateAnyway: () => void;
  translations: {
    duplicateWarning: string;
    useExisting: string;
    createAnyway: string;
  };
}

export const DuplicateWarning: React.FC<DuplicateWarningProps> = ({
  duplicates,
  onUseExisting,
  onCreateAnyway,
  translations,
}) => {
  if (duplicates.length === 0) return null;

  const exactMatch = duplicates.find((d) => d.isExactMatch);
  const similarMatches = duplicates.filter((d) => !d.isExactMatch);

  return (
    <div
      className="rounded-md border border-warning-200 bg-warning-50 p-4 dark:border-warning-800 dark:bg-warning-800/30"
      role="alert"
      aria-live="polite"
      data-testid="duplicate-warning"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="h-5 w-5 text-warning-600 dark:text-warning-400 flex-shrink-0 mt-0.5" />
        <div className="flex-1 space-y-3">
          <p className="text-sm font-medium text-warning-800 dark:text-warning-400">
            {translations.duplicateWarning}
          </p>

          {/* Exact match */}
          {exactMatch && (
            <div
              className="flex items-center justify-between gap-2 p-2 rounded bg-warning-100 dark:bg-warning-800/30"
              data-testid="exact-match-item"
            >
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-warning-600 dark:text-warning-400" />
                <span className="text-sm font-medium text-warning-800 dark:text-warning-400">
                  {exactMatch.company.name}
                </span>
                <span className="text-xs px-1.5 py-0.5 rounded bg-warning-200 text-warning-800 dark:bg-warning-800 dark:text-warning-400">
                  Exact match
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onUseExisting(exactMatch.company)}
                className="h-7 text-xs"
                data-testid="use-existing-button"
              >
                <CheckCircle className="h-3 w-3 mr-1" />
                {translations.useExisting}
              </Button>
            </div>
          )}

          {/* Similar matches */}
          {similarMatches.length > 0 && (
            <div className="space-y-1">
              {similarMatches.slice(0, 3).map((match) => (
                <div
                  key={match.company.id}
                  className="flex items-center justify-between gap-2 p-2 rounded bg-white/50 dark:bg-black/20"
                  data-testid="similar-match-item"
                >
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-warning-600 dark:text-warning-400" />
                    <span className="text-sm text-warning-800 dark:text-warning-400">
                      {match.company.name}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onUseExisting(match.company)}
                    className="h-7 text-xs"
                  >
                    {translations.useExisting}
                  </Button>
                </div>
              ))}
            </div>
          )}

          {/* Create anyway button */}
          <div className="flex justify-end pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onCreateAnyway}
              className="text-xs"
              data-testid="create-anyway-button"
            >
              {translations.createAnyway}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DuplicateWarning;
