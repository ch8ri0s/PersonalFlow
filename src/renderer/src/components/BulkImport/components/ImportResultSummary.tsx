// SPDX-License-Identifier: EUPL-1.2
/**
 * Import Result Summary Component
 * The CSV report's counts (Story 93.5): added, merged, skipped, failed.
 */

import React from 'react';
import { CheckCircle, GitMerge, SkipForward, XCircle } from 'lucide-react';
import { useTranslation } from '../../../hooks';

interface ImportResultCounts {
  added: number;
  merged: number;
  skipped: number;
  failed: number;
}

interface ImportResultSummaryProps {
  result: ImportResultCounts;
  'data-testid'?: string;
}

const CARDS = [
  {
    id: 'added',
    Icon: CheckCircle,
    tone: 'text-success-600 dark:text-success-400',
  },
  { id: 'merged', Icon: GitMerge, tone: 'text-primary' },
  { id: 'skipped', Icon: SkipForward, tone: 'text-muted-foreground' },
  {
    id: 'failed',
    Icon: XCircle,
    tone: 'text-error-600 dark:text-error-300',
  },
] as const;

export const ImportResultSummary: React.FC<ImportResultSummaryProps> = ({
  result,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();
  return (
    <dl
      data-testid={dataTestId || 'import-execution-complete-summary'}
      className="grid grid-cols-2 md:grid-cols-4 gap-4"
    >
      {/* Each card is the dt/dd group itself (a div directly in the dl, valid
          HTML); the decorative icon sits in the dd, placed on the card's right. */}
      {CARDS.map(({ id, Icon, tone }) => (
        <div
          key={id}
          data-testid={`import-execution-complete-${id}`}
          className="relative bg-card border rounded-lg p-4 pr-16"
        >
          <dt className="text-sm text-muted-foreground">
            {t(`bulkImport.report.counts.${id}`)}
          </dt>
          <dd className={`text-2xl font-bold ${tone}`}>
            {result[id]}
            <Icon
              aria-hidden="true"
              className={`absolute right-4 top-1/2 w-8 h-8 -translate-y-1/2 ${tone}`}
            />
          </dd>
        </div>
      ))}
    </dl>
  );
};
