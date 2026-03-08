// SPDX-License-Identifier: EUPL-1.2
/**
 * ChangeReviewQueue - List of contacts with pending changes
 * Story 9-2, AC2/AC3
 */

import React, { useEffect } from 'react';
import { RefreshCw, CheckCheck, Inbox } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { useMacContactsChanges } from '../../hooks/integrations/useMacContactsChanges';
import { ChangeReviewCard } from './ChangeReviewCard';

export const ChangeReviewQueue: React.FC = () => {
  const { t } = useTranslation();
  const {
    changes,
    loading,
    detecting,
    error,
    detectChanges,
    refreshChanges,
    acceptChange,
    ignoreChange,
    acceptAll,
  } = useMacContactsChanges();

  useEffect(() => {
    refreshChanges();
  }, [refreshChanges]);

  // Group changes by contact
  const groupedChanges = changes.reduce(
    (groups, change) => {
      const key = change.contactId;
      if (!groups[key]) {
        groups[key] = [];
      }
      groups[key].push(change);
      return groups;
    },
    {} as Record<string, typeof changes>
  );

  const handleAcceptAll = (contactId: string) => {
    acceptAll(contactId);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold">
          {t('settings.integrations.macContacts.changes.reviewTitle')}
        </h3>
        <button
          onClick={detectChanges}
          disabled={detecting}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors"
          aria-label={t(
            'settings.integrations.macContacts.changes.detectChanges'
          )}
        >
          <RefreshCw
            className={`h-4 w-4 ${detecting ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {detecting
            ? t('settings.integrations.macContacts.changes.detecting')
            : t('settings.integrations.macContacts.changes.detectChanges')}
        </button>
      </div>

      {error && (
        <div
          className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive"
          role="alert"
        >
          {error}
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center py-8">
          <RefreshCw
            className="h-6 w-6 animate-spin text-muted-foreground"
            aria-hidden="true"
          />
          <span className="sr-only">
            {t('settings.integrations.macContacts.changes.loading')}
          </span>
        </div>
      )}

      {!loading && changes.length === 0 && (
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <Inbox className="h-12 w-12 mb-3" aria-hidden="true" />
          <p>{t('settings.integrations.macContacts.changes.noChanges')}</p>
        </div>
      )}

      {!loading &&
        Object.entries(groupedChanges).map(([contactId, contactChanges]) => (
          <div key={contactId} className="space-y-2">
            {contactChanges.length > 1 && (
              <div className="flex justify-end">
                <button
                  onClick={() => handleAcceptAll(contactId)}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                  aria-label={t(
                    'settings.integrations.macContacts.changes.acceptAll'
                  )}
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('settings.integrations.macContacts.changes.acceptAll')}
                </button>
              </div>
            )}
            {contactChanges.map((change) => (
              <ChangeReviewCard
                key={change.id}
                change={change}
                onAccept={acceptChange}
                onIgnore={ignoreChange}
              />
            ))}
          </div>
        ))}
    </div>
  );
};
