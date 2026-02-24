// SPDX-License-Identifier: EUPL-1.2
/**
 * DataSourcePanel - Generic data source panel component
 * Story 5.10 Task 4.1: Accepts sourceId prop and renders connection status,
 * scan progress, alerts, and suggestions using generic sub-components.
 *
 * Uses DataSourceConfig, i18n `datasource.${sourceId}.*` keys, and
 * generic hooks (useDataSourceScan, useDataSourceDisconnect).
 */
import React from 'react';
import { Card, CardContent } from '../../ui';
import { DataSourcePanelHeader } from './components/DataSourcePanelHeader';
import { DataSourcePanelAlerts } from './components/DataSourcePanelAlerts';
import { DataSourceScanProgress } from './components/DataSourceScanProgress';
import { DataSourceDisconnectDialog } from './components/DataSourceDisconnectDialog';
import { useDataSourceScan } from '../../hooks/integrations/useDataSourceScan';
import { useDataSourceDisconnect } from '../../hooks/integrations/useDataSourceDisconnect';

export interface DataSourcePanelProps {
  sourceId: string;
  /** Whether the source is connected (e.g., OAuth complete) */
  isConnected: boolean;
  /** Source-specific loading state */
  isLoading?: boolean;
  /** User email or identifier for the connection */
  userEmail?: string;
  /** Error from connection check */
  connectionError?: string;
  /** Connection loading state */
  connectionLoading?: boolean;
  /** Suggestions count to display in header badge */
  suggestionsCount?: number;
  /** Error message to display */
  error?: string | null;
  /** Success message to display */
  successMessage?: string | null;
  /** Handler for connect button */
  onConnect: () => void;
  /** Handler for refreshing suggestion list */
  onRefreshSuggestions?: (isRefresh?: boolean) => Promise<void>;
  /** Handler called after successful disconnect */
  onDisconnected?: () => void;
  children?: React.ReactNode;
}

export const DataSourcePanel: React.FC<DataSourcePanelProps> = ({
  sourceId,
  isConnected,
  isLoading = false,
  suggestionsCount = 0,
  error = null,
  successMessage = null,
  onConnect: _onConnect,
  onRefreshSuggestions,
  onDisconnected,
  children,
}) => {
  const { progress, isScanning } = useDataSourceScan(sourceId);
  const disconnect = useDataSourceDisconnect(sourceId, {
    onDisconnected: () => {
      onRefreshSuggestions?.(true);
      onDisconnected?.();
    },
  });

  const handleRefresh = onRefreshSuggestions ?? (async () => {});

  return (
    <Card data-testid={`datasource-${sourceId}-panel`}>
      <DataSourcePanelHeader
        sourceId={sourceId}
        suggestionsCount={suggestionsCount}
        isConnected={isConnected}
        isLoading={isLoading || isScanning}
        onRefresh={handleRefresh}
      />

      <CardContent data-testid={`datasource-${sourceId}-panel-content`}>
        <DataSourcePanelAlerts
          error={error}
          successMessage={successMessage}
        />

        <DataSourceScanProgress
          sourceId={sourceId}
          progress={progress}
        />

        {children}
      </CardContent>

      <DataSourceDisconnectDialog
        sourceId={sourceId}
        open={disconnect.dialogOpen}
        onOpenChange={disconnect.closeDialog}
        pendingSuggestionsCount={disconnect.pendingSuggestionsCount}
        pendingSuggestionsApproximate={disconnect.pendingSuggestionsApproximate}
        isScanning={disconnect.isScanning}
        disconnecting={disconnect.disconnecting}
        onConfirm={disconnect.handleDisconnect}
      />
    </Card>
  );
};

export default DataSourcePanel;
