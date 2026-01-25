import React from 'react';
import { Loader2, Plug } from 'lucide-react';
import { Button } from '../../../ui';

interface GmailConnectionStatusProps {
  loading: boolean;
  isConnected: boolean;
  userEmail?: string;
  error?: string;
  onConnect: () => void;
}

export const GmailConnectionStatus: React.FC<GmailConnectionStatusProps> = ({
  loading,
  isConnected,
  error,
  onConnect,
}) => {
  if (loading) {
    return (
      <div
        className="flex items-center justify-center py-8"
        data-testid="gmail-suggestions-panel-connection-checking"
      >
        <Loader2 className="h-6 w-6 animate-spin mr-2" />
        <span className="text-muted-foreground">
          Checking Gmail connection...
        </span>
      </div>
    );
  }

  if (!isConnected) {
    return (
      <div
        className="text-center py-8"
        data-testid="gmail-suggestions-panel-not-connected"
      >
        <Plug className="h-8 w-8 text-muted-foreground mx-auto mb-4" />
        <p className="text-sm text-muted-foreground mb-4">
          Gmail is not connected. Connect your Gmail account to see contact
          suggestions.
        </p>
        <Button
          onClick={onConnect}
          disabled={loading}
          className="flex items-center gap-2"
          data-testid="gmail-suggestions-panel-connect-button"
        >
          Connect Gmail
        </Button>
        {error && (
          <p
            className="text-sm text-red-600 mt-2"
            data-testid="gmail-suggestions-panel-connection-error"
          >
            {error}
          </p>
        )}
      </div>
    );
  }

  return null;
};
