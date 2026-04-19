// SPDX-License-Identifier: EUPL-1.2
/**
 * ImportSummaryDisplay — 3-bucket import summary UI
 * Extracted from AppleContactsSyncPanel (Story 9-5, AC6)
 */

import React from 'react';
import type { ImportSummary } from './hooks/useAppleSync';
import { conflictCount, errorCount } from './hooks/useAppleSync';

type TranslateFunction = (
  key: string,
  opts?: Record<string, unknown>
) => string;

export interface ImportSummaryDisplayProps {
  importSummary: ImportSummary;
  duplicateGroupCount: number | null;
  detectingDuplicates: boolean;
  t: TranslateFunction;
}

export const ImportSummaryDisplay: React.FC<ImportSummaryDisplayProps> = ({
  importSummary,
  duplicateGroupCount,
  detectingDuplicates,
  t,
}) => (
  <div className="bg-success-50 border border-success-200 rounded-lg p-6">
    <h3 className="text-lg font-medium text-success-800 mb-3">
      {t('settings.integrations.macContacts.importComplete')}
    </h3>
    <div className="grid grid-cols-3 gap-3">
      <div className="text-center p-3 bg-card rounded-lg">
        <p className="text-2xl font-bold text-success-700">
          {importSummary.created}
        </p>
        <p className="text-xs text-success-600">
          {t('settings.integrations.macContacts.created')}
        </p>
      </div>
      <div className="text-center p-3 bg-card rounded-lg">
        <p className="text-2xl font-bold text-info-700">
          {importSummary.updated}
        </p>
        <p className="text-xs text-info-600">
          {t('settings.integrations.macContacts.matched')}
        </p>
      </div>
      <div className="text-center p-3 bg-card rounded-lg">
        <p className="text-2xl font-bold text-warning-600">
          {detectingDuplicates
            ? '\u2026'
            : (duplicateGroupCount ?? conflictCount(importSummary.conflicts))}
        </p>
        <p className="text-xs text-warning-600">
          {detectingDuplicates
            ? t('settings.integrations.macContacts.detectingDuplicates')
            : duplicateGroupCount !== null
              ? t('settings.integrations.macContacts.duplicateGroups')
              : t('settings.integrations.macContacts.needsReview')}
        </p>
      </div>
    </div>
    {/* Error bucket -- only if errors > 0 */}
    {errorCount(importSummary.errors) > 0 && (
      <div className="text-center p-3 bg-card rounded-lg mt-3">
        <p className="text-2xl font-bold text-error-700">
          {errorCount(importSummary.errors)}
        </p>
        <p className="text-xs text-error-600">
          {t('settings.integrations.macContacts.errors')}
        </p>
      </div>
    )}
    {/* Review Duplicates link */}
    {(duplicateGroupCount ?? conflictCount(importSummary.conflicts)) > 0 &&
      !detectingDuplicates && (
        <p className="mt-3 text-sm text-warning-600">
          <a
            href="#duplicates"
            className="underline hover:text-warning-700"
            data-testid="review-duplicates-link"
          >
            {t('settings.integrations.macContacts.reviewDuplicates')}
          </a>
        </p>
      )}
  </div>
);
