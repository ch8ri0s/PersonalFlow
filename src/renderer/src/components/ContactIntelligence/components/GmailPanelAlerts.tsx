// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { XCircle, TrendingUp } from 'lucide-react';
import { Button, Alert, AlertDescription } from '../../../ui';

interface GmailPanelAlertsProps {
  error: string | null;
  successMessage: string | null;
  recentlyRejected: any | null;
  onUndoRejection: () => void;
}

export const GmailPanelAlerts: React.FC<GmailPanelAlertsProps> = ({
  error,
  successMessage,
  recentlyRejected,
  onUndoRejection,
}) => {
  return (
    <>
      {error && (
        <Alert
          className="mb-4"
          data-testid="gmail-suggestions-panel-error-alert"
        >
          <XCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {successMessage && (
        <Alert
          className="mb-4"
          data-testid="gmail-suggestions-panel-success-alert"
        >
          <TrendingUp className="h-4 w-4" />
          <AlertDescription className="text-success-700">
            {successMessage}
          </AlertDescription>
        </Alert>
      )}

      {recentlyRejected && (
        <Alert
          className="mb-4"
          data-testid="gmail-suggestions-panel-rejection-alert"
        >
          <AlertDescription className="flex items-center justify-between">
            <span>Suggestion dismissed</span>
            <Button
              size="sm"
              variant="outline"
              onClick={onUndoRejection}
              data-testid="gmail-suggestions-panel-undo-button"
            >
              Undo
            </Button>
          </AlertDescription>
        </Alert>
      )}
    </>
  );
};
