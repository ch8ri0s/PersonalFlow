// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { ContactSuggestion } from '../../../../../types/shared/ContactSuggestion';
import { GmailConnectionStatus } from './GmailConnectionStatus';
import { LoadingState, EmptyState } from './GmailSuggestionsListStates';
import { GmailSuggestionsList } from './GmailSuggestionsList';

interface GmailPanelContentProps {
  gmailLoading: boolean;
  isConnected: boolean;
  userEmail?: string;
  error?: string;
  isLoading: boolean;
  suggestions: ContactSuggestion[];
  hasMore: boolean;
  loadingMore: boolean;
  blacklistedIds: Set<string>;
  onConnect: () => void;
  onDisconnect?: () => void;
  disconnecting?: boolean;
  onContactClick: (suggestion: ContactSuggestion) => void;
  onAddContact: (suggestion: ContactSuggestion) => void;
  onRejectSuggestion: (suggestion: ContactSuggestion) => Promise<void>;
  onLoadMore: () => Promise<void>;
  onResetBlacklist: () => void;
  /** Story 5.6: Refresh callback */
  onRefresh?: () => void;
  /** Story 5.6: Whether a scan/refresh is running */
  isScanning?: boolean;
  /** Story 5.6: Last scan timestamp (ISO string) */
  lastScanAt?: string | null;
  /** Story 5.6: Rate limit status */
  rateLimited?: boolean;
  rateLimitRetryInSeconds?: number;
}

export const GmailPanelContent: React.FC<GmailPanelContentProps> = (props) => {
  const { t } = useTranslation();
  const {
    gmailLoading,
    isConnected,
    userEmail,
    error,
    isLoading,
    suggestions,
    hasMore,
    loadingMore,
    blacklistedIds,
    onConnect,
    onDisconnect,
    disconnecting,
    onContactClick,
    onAddContact,
    onRejectSuggestion,
    onLoadMore,
    onResetBlacklist,
    onRefresh,
    isScanning,
    lastScanAt,
    rateLimited,
    rateLimitRetryInSeconds,
  } = props;

  // Not connected or checking connection — show connection status only
  if (gmailLoading || !isConnected) {
    return (
      <GmailConnectionStatus
        loading={gmailLoading}
        isConnected={isConnected}
        userEmail={userEmail}
        error={error}
        onConnect={onConnect}
      />
    );
  }

  // Connected — show status bar with disconnect button, then content below
  return (
    <>
      <GmailConnectionStatus
        loading={false}
        isConnected={true}
        userEmail={userEmail}
        error={error}
        onConnect={onConnect}
        onDisconnect={onDisconnect}
        disconnecting={disconnecting}
        onRefresh={onRefresh}
        isScanning={isScanning}
        lastScanAt={lastScanAt}
        rateLimited={rateLimited}
        rateLimitRetryInSeconds={rateLimitRetryInSeconds}
      />

      {isLoading && suggestions.length === 0 ? (
        <LoadingState message={t('intelligence.loadingGmailSuggestions')} />
      ) : !isLoading && suggestions.length === 0 ? (
        <EmptyState
          userEmail={userEmail}
          onScanNow={onRefresh}
          isScanning={isScanning}
        />
      ) : (
        <GmailSuggestionsList
          suggestions={suggestions}
          hasMore={hasMore}
          loadingMore={loadingMore}
          blacklistedIds={blacklistedIds}
          onContactClick={onContactClick}
          onAddContact={onAddContact}
          onRejectSuggestion={onRejectSuggestion}
          onLoadMore={onLoadMore}
          onResetBlacklist={onResetBlacklist}
        />
      )}
    </>
  );
};
