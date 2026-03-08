// SPDX-License-Identifier: EUPL-1.2
/**
 * CompanyChangeHighlight - Special visual treatment for company transitions
 * Story 9-2, AC4
 */

import React from 'react';
import { Building2, ArrowRight } from 'lucide-react';
import { useTranslation } from '../../hooks';

interface CompanyChangeHighlightProps {
  oldCompany: string;
  newCompany: string;
}

export const CompanyChangeHighlight: React.FC<CompanyChangeHighlightProps> = ({
  oldCompany,
  newCompany,
}) => {
  const { t } = useTranslation();

  return (
    <div
      className="flex items-center gap-3 rounded-lg border border-warning-200 bg-warning-50 p-3 dark:border-warning-800 dark:bg-warning-800/30"
      data-testid="company-change-highlight"
    >
      <Building2
        className="h-5 w-5 text-warning-600 dark:text-warning-400 shrink-0"
        aria-hidden="true"
      />
      <div className="flex items-center gap-2 text-sm">
        <span className="font-medium text-warning-800 dark:text-warning-400">
          {t('settings.integrations.macContacts.changes.companyTransition')}:
        </span>
        <span className="line-through text-warning-600/70 dark:text-warning-400/70">
          {oldCompany || '—'}
        </span>
        <ArrowRight
          className="h-4 w-4 text-warning-600 dark:text-warning-400 shrink-0"
          aria-hidden="true"
        />
        <span className="font-semibold text-warning-800 dark:text-warning-400">
          {newCompany || '—'}
        </span>
      </div>
    </div>
  );
};
