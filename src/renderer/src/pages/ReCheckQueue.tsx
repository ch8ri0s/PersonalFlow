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
 *
 * Story 49.5: a second tab, "What to Fix", lists contacts with open profile
 * gaps (`WhatToFixList`). It lives here, in the freshness work queue, rather
 * than as a queue or rail item of its own; `?tab=what-to-fix` deep-links to it
 * (the Dashboard tile does).
 *
 * Slice 1-reconnect-ui: a third tab, "Reconnect", lists the contacts going cold
 * from `relationship:getEngagementSuggestions` (Story 55.2); `?tab=reconnect`
 * deep-links to it.
 */
import React, { useCallback, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ShieldAlert, ShieldQuestion, ChevronRight } from 'lucide-react';
import { useTranslation, useContacts } from '../hooks';
import { analyticsService } from '../services/AnalyticsService';
import { PageHeader } from '../components/molecules/PageHeader';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorMessage } from '../components/ErrorMessage';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui';
import { WhatToFixList } from '../components/ContactIntelligence/WhatToFixList';
import { ReconnectSuggestionsList } from '../components/ContactIntelligence/ReconnectSuggestionsList';
import { verificationStatus } from '../utils/staleness';
import type { Contact } from '../types/domain/contact';

const RECHECK_QUEUE_LIMIT = 25;

const VERIFICATION_TAB = 'verification';
const WHAT_TO_FIX_TAB = 'what-to-fix';
const RECONNECT_TAB = 'reconnect';
const URL_TABS: ReadonlySet<string> = new Set([WHAT_TO_FIX_TAB, RECONNECT_TAB]);

function contactDisplayName(contact: Contact, unnamed: string): string {
  const full = `${contact.firstName || ''} ${contact.lastName || ''}`.trim();
  return full || contact.displayName || contact.email || unnamed;
}

/** The Story 55.3 verification queue: the stalest contacts first. */
const VerificationQueue: React.FC = () => {
  const navigate = useNavigate();
  const { t, tContacts } = useTranslation();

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
        className="flex items-center justify-center py-8"
        data-testid="recheck-queue-loading"
      >
        <LoadingSpinner />
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="flex items-center justify-center py-8"
        data-testid="recheck-queue-error"
      >
        <ErrorMessage message={error} />
      </div>
    );
  }

  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground">
        {t('recheckQueue.description')}
      </p>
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
            const name = contactDisplayName(
              contact,
              tContacts('unnamedContact')
            );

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
    </>
  );
};

/** A positive whole page number from the URL, else 1. */
function pageParam(raw: string | null): number {
  const page = Number(raw);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export const ReCheckQueue: React.FC = () => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab') ?? '';
  const tab = URL_TABS.has(requestedTab) ? requestedTab : VERIFICATION_TAB;

  useEffect(() => {
    void analyticsService.trackPageView('recheck-queue');
  }, []);

  // Functional updates keep every other search param.
  const handleTabChange = useCallback(
    (value: string) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (URL_TABS.has(value)) next.set('tab', value);
          else next.delete('tab');
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  // Story 49.5: the What to Fix page survives a round trip to a contact.
  const handlePageChange = useCallback(
    (page: number) => {
      setSearchParams(
        (prev) => {
          if (prev.get('page') === String(page)) return prev;
          const next = new URLSearchParams(prev);
          next.set('page', String(page));
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  return (
    <div
      className="flex h-full flex-col overflow-y-auto px-6 py-5"
      data-testid="page-recheck-queue"
    >
      <PageHeader
        title={t('recheckQueue.title')}
        data-testid="recheck-queue-header"
      />
      <Tabs value={tab} onValueChange={handleTabChange} className="w-full">
        <TabsList className="mb-4">
          <TabsTrigger
            value={VERIFICATION_TAB}
            data-testid="recheck-queue-tab-verification"
          >
            {t('recheckQueue.tabs.verification')}
          </TabsTrigger>
          <TabsTrigger
            value={WHAT_TO_FIX_TAB}
            data-testid="recheck-queue-tab-what-to-fix"
          >
            {t('recheckQueue.tabs.whatToFix')}
          </TabsTrigger>
          <TabsTrigger
            value={RECONNECT_TAB}
            data-testid="recheck-queue-tab-reconnect"
          >
            {t('recheckQueue.tabs.reconnect')}
          </TabsTrigger>
        </TabsList>
        <TabsContent value={VERIFICATION_TAB}>
          <VerificationQueue />
        </TabsContent>
        <TabsContent value={WHAT_TO_FIX_TAB}>
          <WhatToFixList
            initialPage={pageParam(searchParams.get('page'))}
            onPageChange={handlePageChange}
          />
        </TabsContent>
        <TabsContent value={RECONNECT_TAB}>
          <ReconnectSuggestionsList />
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default ReCheckQueue;
