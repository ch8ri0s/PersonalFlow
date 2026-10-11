// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Card, CardContent } from '../../ui';
import type { ContactSuggestion } from '../../../../types/shared/ContactSuggestion';
import { useGmailStatus } from './hooks/useGmailStatus';
import { GmailPanelHeader } from './components/GmailPanelHeader';
import { GmailPanelAlerts } from './components/GmailPanelAlerts';
import { GmailPanelContent } from './components/GmailPanelContent';
import { useGmailDisconnect } from '../../hooks/integrations/useGmailDisconnect';
import { useGmailScan } from '../../hooks/integrations/useGmailScan';
import { GmailDisconnectDialog } from '../integrations/GmailDisconnect';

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
  const { gmailStatus, handleConnectGmail, consentDialog } = useGmailStatus();
  const {
    refreshScan,
    getLastScanTimestamp,
    isScanning: scanIsScanning,
    progress,
  } = useGmailScan();
  const {
    dialogOpen,
    disconnecting,
    openDialog,
    closeDialog,
    handleDisconnect,
    pendingSuggestionsCount,
    pendingSuggestionsApproximate,
    isScanning: disconnectIsScanning,
  } = useGmailDisconnect({
    onDisconnected: () => {
      // Refresh status after disconnect
      onLoadSuggestions(true);
    },
  });

  const [lastScanAt, setLastScanAt] = useState<string | null>(null);
  const autoScanTriggered = useRef(false);

  // Load last scan timestamp on mount
  useEffect(() => {
    getLastScanTimestamp().then(setLastScanAt);
  }, [getLastScanTimestamp]);

  // Auto-reload suggestions and refresh lastScanAt when scan completes
  useEffect(() => {
    if (progress.status === 'completed') {
      onLoadSuggestions(true);
      getLastScanTimestamp().then(setLastScanAt);
    }
  }, [progress.status, onLoadSuggestions, getLastScanTimestamp]);

  // Auto-trigger scan when Gmail is connected but no suggestions exist.
  // Covers first-time setup and cases where a prior scan produced zero results.
  useEffect(() => {
    if (
      autoScanTriggered.current ||
      gmailStatus.loading ||
      !gmailStatus.isConnected ||
      isLoading ||
      scanIsScanning ||
      suggestions.length > 0
    ) {
      return;
    }
    autoScanTriggered.current = true;
    refreshScan({ force: true });
  }, [
    gmailStatus.loading,
    gmailStatus.isConnected,
    isLoading,
    scanIsScanning,
    suggestions.length,
    refreshScan,
  ]);

  const handleRefreshScan = useCallback(() => {
    refreshScan({ force: true });
  }, [refreshScan]);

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
          onDisconnect={openDialog}
          disconnecting={disconnecting}
          onContactClick={onContactClick}
          onAddContact={onAddContact}
          onRejectSuggestion={onRejectSuggestion}
          onLoadMore={onLoadMore}
          onResetBlacklist={onResetBlacklist}
          onRefresh={handleRefreshScan}
          isScanning={scanIsScanning}
          lastScanAt={lastScanAt}
          rateLimited={progress.rateLimited}
          rateLimitRetryInSeconds={progress.rateLimitRetryInSeconds}
        />
      </CardContent>

      <GmailDisconnectDialog
        open={dialogOpen}
        onOpenChange={closeDialog}
        pendingSuggestionsCount={pendingSuggestionsCount}
        pendingSuggestionsApproximate={pendingSuggestionsApproximate}
        isScanning={disconnectIsScanning}
        disconnecting={disconnecting}
        onConfirm={handleDisconnect}
      />

      {/* Consent disclosure before Gmail OAuth (Story 62.2 AC13) */}
      {consentDialog}
    </Card>
  );
};

export default GmailSuggestionsPanel;
