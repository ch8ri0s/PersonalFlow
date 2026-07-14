// SPDX-License-Identifier: EUPL-1.2
/**
 * SyncConflictsSection -- renders the open sync-conflict cards inline in the
 * existing Suggestions / Review Inbox page (Story 53.2, AC4). Hidden
 * entirely when there are no open conflicts, so it never adds noise to the
 * common case. NOT a new bespoke inbox (UX-DR7) -- just another card type on
 * the same page as `SuggestionsInbox`.
 */
import { useTranslation } from 'react-i18next';
import { Button } from '../../ui/shadcn/button';
import { LoadingSpinner } from '../LoadingSpinner';
import { SyncConflictCard } from './SyncConflictCard';
import { useSyncConflicts } from '../../hooks/sync/useSyncConflicts';
import { cn } from '../../lib/utils';

export interface SyncConflictsSectionProps {
  className?: string;
}

export const SyncConflictsSection = ({
  className,
}: SyncConflictsSectionProps) => {
  const { t } = useTranslation();
  const { conflicts, isLoading, error, refresh, resolvingId, resolve } =
    useSyncConflicts();

  if (isLoading && conflicts.length === 0 && !error) {
    return null; // avoid a loading flash when there is nothing to show
  }
  if (!isLoading && !error && conflicts.length === 0) {
    return null; // no open conflicts -- section is invisible by default
  }

  return (
    <section
      className={cn('flex flex-col gap-3', className)}
      aria-label={t('syncConflicts.title')}
    >
      <div>
        <h2 className="text-lg font-semibold">{t('syncConflicts.title')}</h2>
        <p className="text-sm text-muted-foreground">
          {t('syncConflicts.description')}
        </p>
      </div>

      {error && (
        <div className="bg-destructive/10 text-destructive rounded-md p-4">
          <p className="text-sm">{error}</p>
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={refresh}
          >
            {t('syncConflicts.tryAgain')}
          </Button>
        </div>
      )}

      {isLoading && conflicts.length === 0 && !error && (
        <div className="flex items-center justify-center py-8">
          <LoadingSpinner size="md" centered={false} />
        </div>
      )}

      {conflicts.length > 0 && (
        <div className="grid gap-4">
          {conflicts.map((conflict) => (
            <SyncConflictCard
              key={conflict.id}
              conflict={conflict}
              onResolve={resolve}
              isResolving={resolvingId === conflict.id}
            />
          ))}
        </div>
      )}
    </section>
  );
};
