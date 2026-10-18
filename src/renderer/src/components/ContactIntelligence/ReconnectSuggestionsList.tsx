// SPDX-License-Identifier: EUPL-1.2
/**
 * ReconnectSuggestionsList (slice 1-reconnect-ui) — the "Reconnect" tab of the
 * Re-check Queue: contacts going cold, stalest first, from
 * `relationship:getEngagementSuggestions`. The backend ships i18n keys + params
 * (no prose), localized here. Urgency is text, never colour alone.
 */
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LoadingSpinner } from '../LoadingSpinner';
import { useReconnectSuggestions } from '../../hooks/domain/useReconnectSuggestions';

const RECONNECT_LIMIT = 25;

export const ReconnectSuggestionsList: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { suggestions, loading, error } =
    useReconnectSuggestions(RECONNECT_LIMIT);

  if (loading) {
    return (
      <div
        className="flex items-center justify-center py-8"
        role="status"
        aria-label={t('recheckQueue.reconnect.loading')}
        data-testid="reconnect-loading"
      >
        <LoadingSpinner />
      </div>
    );
  }

  if (error) {
    return (
      <p
        role="alert"
        className="text-sm text-destructive"
        data-testid="reconnect-error"
      >
        {error}
      </p>
    );
  }

  if (suggestions.length === 0) {
    return (
      <p
        className="text-sm text-muted-foreground"
        data-testid="reconnect-empty"
      >
        {t('recheckQueue.reconnect.empty')}
      </p>
    );
  }

  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground">
        {t('recheckQueue.reconnect.description')}
      </p>
      <ul
        className="divide-y divide-border rounded-[var(--radius-md)] border border-border"
        aria-label={t('recheckQueue.reconnect.listLabel')}
        data-testid="reconnect-list"
      >
        {suggestions.map((suggestion) => {
          const name =
            suggestion.contactName ?? t('recheckQueue.reconnect.unnamed');
          const action = suggestion.recommendedActions[0];
          return (
            <li key={suggestion.id}>
              <button
                type="button"
                onClick={() => navigate(`/contacts/${suggestion.contactId}`)}
                aria-label={t('recheckQueue.reconnect.openContact', { name })}
                data-testid={`reconnect-suggestion-${suggestion.id}`}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-action-primary"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-sm font-medium text-foreground">
                    {t(suggestion.titleKey, suggestion.descriptionParams)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t(suggestion.descriptionKey, suggestion.descriptionParams)}
                  </span>
                  <span className="flex gap-2 text-xs text-muted-foreground">
                    <span className="font-medium">
                      {t(
                        `recheckQueue.reconnect.urgency.${suggestion.urgency}`
                      )}
                    </span>
                    {action && <span>{t(action.actionKey)}</span>}
                  </span>
                </div>
                <ChevronRight
                  className="h-4 w-4 flex-shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
};

export default ReconnectSuggestionsList;
