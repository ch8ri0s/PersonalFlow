import React from 'react';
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
  onContactClick: (suggestion: ContactSuggestion) => void;
  onAddContact: (suggestion: ContactSuggestion) => void;
  onRejectSuggestion: (suggestion: ContactSuggestion) => Promise<void>;
  onLoadMore: () => Promise<void>;
  onResetBlacklist: () => void;
}

export const GmailPanelContent: React.FC<GmailPanelContentProps> = (props) => {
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
    onContactClick,
    onAddContact,
    onRejectSuggestion,
    onLoadMore,
    onResetBlacklist,
  } = props;

  // Not connected or checking connection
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

  // Loading suggestions
  if (isLoading && suggestions.length === 0) {
    return <LoadingState message="Loading Gmail suggestions..." />;
  }

  // No suggestions
  if (!isLoading && suggestions.length === 0) {
    return <EmptyState userEmail={userEmail} />;
  }

  // Show suggestions
  return (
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
  );
};
