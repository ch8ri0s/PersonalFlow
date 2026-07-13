// SPDX-License-Identifier: EUPL-1.2
/**
 * Re-check Queue (Story 55.3 — Freshness Cockpit).
 *
 * Lists the stalest contacts (verification-staleness sort, never-verified
 * last... actually first — most stale) via the LIVE path (`kg:entity:getByType`
 * with `order_by: 'verification_staleness'`). Each row navigates to the contact
 * profile (existing contact navigation). The "one-click open LinkedIn tab"
 * deep-link is deferred (ContactDetail `activeTab` is local state — same gap
 * 55.6 deferred); the user opens the LinkedIn tab from the profile.
 */
import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, ShieldQuestion, ChevronRight } from 'lucide-react';
import { useTranslation } from '../hooks';
import { useContacts } from '../hooks';
import { analyticsService } from '../services/AnalyticsService';
import { PageHeader } from '../components/molecules/PageHeader';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorMessage } from '../components/ErrorMessage';
import { verificationStatus } from '../utils/staleness';
import type { Contact } from '../types/domain/contact';

const RECHECK_QUEUE_LIMIT = 25;

function contactDisplayName(contact: Contact): string {
  const full = `${contact.firstName || ''} ${contact.lastName || ''}`.trim();
  return full || contact.displayName || contact.email || 'Unnamed Contact';
}

export const ReCheckQueue: React.FC = () => {
  const navigate = useNavigate();
  const { t, tContacts } = useTranslation();

  useEffect(() => {
    analyticsService.trackPageView('recheck-queue');
  }, []);

  const {
    data: rawContacts,
    loading,
    error,
  } = useContacts(
    // Story 55.3: the queue lists ONLY stale/never-verified contacts (same
    // filter the dashboard tile + contacts filter use), stalest-first — never
    // the full contact list.
    { verification_stale: true },
    undefined,
    {
      limit: RECHECK_QUEUE_LIMIT,
      offset: 0,
      sort: [{ field: 'verification_staleness', direction: 'asc' }],
    }
  );

  const contacts = (rawContacts as Contact[] | null) ?? [];

  if (loading && contacts.length === 0) {
    return (
      <div
        className="flex h-full items-center justify-center"
        data-testid="recheck-queue-loading"
      >
        <LoadingSpinner />
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="flex h-full items-center justify-center"
        data-testid="recheck-queue-error"
      >
        <ErrorMessage message={error} />
      </div>
    );
  }

  return (
    <div
      className="flex h-full flex-col px-6 py-5"
      data-testid="page-recheck-queue"
    >
      <PageHeader
        title={t('recheckQueue.title')}
        description={t('recheckQueue.description')}
        data-testid="recheck-queue-header"
      />

      {contacts.length === 0 ? (
        <p
          className="text-sm text-muted-foreground"
          data-testid="recheck-queue-empty"
        >
          {t('recheckQueue.empty')}
        </p>
      ) : (
        <ul
          className="divide-y divide-border rounded-[var(--radius-md)] border border-border"
          aria-label={t('recheckQueue.title')}
          data-testid="recheck-queue-list"
        >
          {contacts.map((contact) => {
            const status = verificationStatus(contact.lastVerifiedAt);
            const dateText = contact.lastVerifiedAt
              ? new Date(contact.lastVerifiedAt).toLocaleDateString()
              : null;
            const isNever = status === 'never';
            const StatusIcon = isNever ? ShieldQuestion : ShieldAlert;
            const statusText =
              isNever || !dateText
                ? tContacts('neverVerified')
                : tContacts('verifiedStaleOn', { date: dateText });
            const name = contactDisplayName(contact);

            return (
              <li key={contact.id}>
                <button
                  type="button"
                  onClick={() => navigate(`/contacts/${contact.id}`)}
                  aria-label={t('recheckQueue.openContact', { name })}
                  data-testid={`recheck-queue-row-${contact.id}`}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-action-primary"
                >
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium text-foreground">
                      {name}
                    </span>
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      {statusText}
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
      )}
    </div>
  );
};

export default ReCheckQueue;
