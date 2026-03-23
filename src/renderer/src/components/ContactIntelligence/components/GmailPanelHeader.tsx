// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Mail, Loader2, RefreshCw } from 'lucide-react';
import { Button, CardHeader, CardTitle, Badge } from '../../../ui';

interface GmailPanelHeaderProps {
  suggestionsCount: number;
  isConnected: boolean;
  isLoading: boolean;
  gmailLoading: boolean;
  onRefresh: (isRefresh?: boolean) => Promise<void>;
}

export const GmailPanelHeader: React.FC<GmailPanelHeaderProps> = ({
  suggestionsCount,
  isConnected,
  isLoading,
  gmailLoading,
  onRefresh,
}) => {
  return (
    <CardHeader
      className="flex flex-row items-center justify-between space-y-0 pb-2"
      data-testid="gmail-suggestions-panel-header"
    >
      <CardTitle className="text-sm font-medium flex items-center">
        <Mail className="h-4 w-4 mr-2" />
        Gmail Contact Suggestions (LLM-Enhanced v2.0 🎯)
        {suggestionsCount > 0 && (
          <Badge
            variant="outline"
            className="ml-2"
            data-testid="gmail-suggestions-panel-count-badge"
          >
            {suggestionsCount} suggestions
          </Badge>
        )}
      </CardTitle>
      {isConnected && (
        <Button
          onClick={() => onRefresh(true)}
          disabled={isLoading || gmailLoading}
          size="sm"
          variant="outline"
          data-testid="gmail-suggestions-panel-refresh-button"
        >
          {isLoading || gmailLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
          Refresh
        </Button>
      )}
    </CardHeader>
  );
};
