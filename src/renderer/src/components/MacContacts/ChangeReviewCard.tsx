// SPDX-License-Identifier: EUPL-1.2
/**
 * ChangeReviewCard - Per-contact card showing all field diffs
 * Story 9-2, AC3
 */

import React from 'react';
import { Check, X, User } from 'lucide-react';
import { useTranslation } from '../../hooks';
import type { DetectedChange } from '../../types/macContacts';
import { FieldDiffDisplay } from './FieldDiffDisplay';
import { CompanyChangeHighlight } from './CompanyChangeHighlight';

interface ChangeReviewCardProps {
  change: DetectedChange;
  onAccept: (changeId: string) => void;
  onIgnore: (changeId: string) => void;
}

export const ChangeReviewCard: React.FC<ChangeReviewCardProps> = ({
  change,
  onAccept,
  onIgnore,
}) => {
  const { t } = useTranslation();

  const companyDiff = change.fieldDiffs.find((d) => d.isCompanyChange);
  const nonCompanyDiffs = change.fieldDiffs.filter((d) => !d.isCompanyChange);

  return (
    <div
      className="rounded-lg border bg-card p-4 space-y-3"
      data-testid="change-review-card"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <User className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <span className="font-medium">{change.contactName}</span>
          <span className="text-xs text-muted-foreground rounded-full bg-muted px-2 py-0.5">
            {t(
              `settings.integrations.macContacts.changes.type.${change.changeType}`
            )}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => onAccept(change.id)}
            className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-100 dark:text-emerald-400 dark:hover:bg-emerald-950/50 transition-colors"
            aria-label={t('settings.integrations.macContacts.changes.accept')}
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            {t('settings.integrations.macContacts.changes.accept')}
          </button>
          <button
            onClick={() => onIgnore(change.id)}
            className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted transition-colors"
            aria-label={t('settings.integrations.macContacts.changes.ignore')}
          >
            <X className="h-4 w-4" aria-hidden="true" />
            {t('settings.integrations.macContacts.changes.ignore')}
          </button>
        </div>
      </div>

      {companyDiff && (
        <CompanyChangeHighlight
          oldCompany={
            typeof companyDiff.oldValue === 'string' ? companyDiff.oldValue : ''
          }
          newCompany={
            typeof companyDiff.newValue === 'string' ? companyDiff.newValue : ''
          }
        />
      )}

      {nonCompanyDiffs.length > 0 && (
        <div className="space-y-1">
          {nonCompanyDiffs.map((diff) => (
            <FieldDiffDisplay key={diff.fieldName} diff={diff} />
          ))}
        </div>
      )}
    </div>
  );
};
