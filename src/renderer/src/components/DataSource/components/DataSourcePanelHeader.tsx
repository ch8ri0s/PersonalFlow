// SPDX-License-Identifier: EUPL-1.2
/**
 * DataSourcePanelHeader - Generic panel header for any data source
 * Story 5.10 Task 4.2: Displays source icon, display name, and count badge.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Mail, Loader2, RefreshCw } from 'lucide-react';
import { Button, CardHeader, CardTitle, Badge } from '../../../ui';

interface DataSourcePanelHeaderProps {
  sourceId: string;
  suggestionsCount: number;
  isConnected: boolean;
  isLoading: boolean;
  onRefresh: (isRefresh?: boolean) => Promise<void>;
}

const SOURCE_ICONS: Record<string, React.ElementType> = {
  gmail: Mail,
};

export const DataSourcePanelHeader: React.FC<DataSourcePanelHeaderProps> = ({
  sourceId,
  suggestionsCount,
  isConnected,
  isLoading,
  onRefresh,
}) => {
  const { t } = useTranslation();
  const Icon = SOURCE_ICONS[sourceId] ?? Mail;
  const displayName = t(`datasource.${sourceId}.displayName`, {
    defaultValue: sourceId,
  });

  return (
    <CardHeader
      className="flex flex-row items-center justify-between space-y-0 pb-2"
      data-testid={`datasource-${sourceId}-panel-header`}
    >
      <CardTitle className="text-sm font-medium flex items-center">
        <Icon className="h-4 w-4 mr-2" aria-hidden="true" />
        {displayName}
        {suggestionsCount > 0 && (
          <Badge
            variant="outline"
            className="ml-2"
            data-testid={`datasource-${sourceId}-count-badge`}
          >
            {suggestionsCount}{' '}
            {t('datasource.common.scanButton', { defaultValue: 'suggestions' })}
          </Badge>
        )}
      </CardTitle>
      {isConnected && (
        <Button
          onClick={() => onRefresh(true)}
          disabled={isLoading}
          size="sm"
          variant="outline"
          data-testid={`datasource-${sourceId}-refresh-button`}
          aria-label={t(`datasource.${sourceId}.refreshButton`, {
            defaultValue: 'Refresh',
          })}
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          )}
          {t('datasource.common.refreshButton', { defaultValue: 'Refresh' })}
        </Button>
      )}
    </CardHeader>
  );
};
