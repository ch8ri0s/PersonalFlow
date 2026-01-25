import React from 'react';
import { Card, CardContent } from '../../ui';
import type { ContactSuggestion } from '../../../../types/shared/ContactSuggestion';
import { useGmailStatus } from './hooks/useGmailStatus';
import { GmailPanelHeader } from './components/GmailPanelHeader';
import { GmailPanelAlerts } from './components/GmailPanelAlerts';
import { GmailPanelContent } from './components/GmailPanelContent';

interface GmailSuggestionsPanelProps {
  suggestions: ContactSuggestion[];
  isLoading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  offset: number;
  blacklistedIds: Set<string>;
  recentlyRejected: any | null;
  successMessage: string | null;
  error: string | null;
  onLoadSuggestions: (isRefresh?: boolean) => Promise<void>;
  onLoadMore: () => Promise<void>;
  onContactClick: (suggestion: ContactSuggestion) => void;
  onAddContact: (suggestion: ContactSuggestion) => void;
  onRejectSuggestion: (suggestion: ContactSuggestion) => Promise<void>;
  onUndoRejection: () => void;
  onResetBlacklist: () => void;
}

const GmailSuggestionsPanel: React.FC<GmailSuggestionsPanelProps> = ({
  suggestions,
  isLoading,
  loadingMore,
  hasMore,
  offset: _offset,
  blacklistedIds,
  recentlyRejected,
  successMessage,
  error,
  onLoadSuggestions,
  onLoadMore,
  onContactClick,
  onAddContact,
  onRejectSuggestion,
  onUndoRejection,
  onResetBlacklist,
}) => {
  const { gmailStatus, handleConnectGmail } = useGmailStatus();

  return (
    <Card data-testid="gmail-suggestions-panel-container">
      <GmailPanelHeader
        suggestionsCount={suggestions.length}
        isConnected={gmailStatus.isConnected}
        isLoading={isLoading}
        gmailLoading={gmailStatus.loading}
        onRefresh={onLoadSuggestions}
      />

      <CardContent data-testid="gmail-suggestions-panel-content">
        <GmailPanelAlerts
          error={error}
          successMessage={successMessage}
          recentlyRejected={recentlyRejected}
          onUndoRejection={onUndoRejection}
        />

        <GmailPanelContent
          gmailLoading={gmailStatus.loading}
          isConnected={gmailStatus.isConnected}
          userEmail={gmailStatus.userEmail}
          error={gmailStatus.error}
          isLoading={isLoading}
          suggestions={suggestions}
          hasMore={hasMore}
          loadingMore={loadingMore}
          blacklistedIds={blacklistedIds}
          onConnect={handleConnectGmail}
          onContactClick={onContactClick}
          onAddContact={onAddContact}
          onRejectSuggestion={onRejectSuggestion}
          onLoadMore={onLoadMore}
          onResetBlacklist={onResetBlacklist}
        />
      </CardContent>
    </Card>
  );
};

export default GmailSuggestionsPanel;
