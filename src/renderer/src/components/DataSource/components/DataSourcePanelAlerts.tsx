// SPDX-License-Identifier: EUPL-1.2
/**
 * DataSourcePanelAlerts - Generic alert display for data source panels
 * Story 5.10 Task 4.5: Shows error, success, and undo alerts.
 */
import React from 'react';

interface DataSourcePanelAlertsProps {
  error: string | null;
  successMessage: string | null;
  recentlyRejected?: any | null;
  onUndoRejection?: () => void;
}

export const DataSourcePanelAlerts: React.FC<DataSourcePanelAlertsProps> = ({
  error,
  successMessage,
  recentlyRejected,
  onUndoRejection,
}) => {
  return (
    <>
      {error && (
        <div
          className="rounded-md bg-destructive/10 text-destructive p-3 text-sm mb-4"
          data-testid="datasource-alert-error"
        >
          {error}
        </div>
      )}
      {successMessage && (
        <div
          className="rounded-md bg-success-50 dark:bg-success-950/30 text-success-700 dark:text-success-300 p-3 text-sm mb-4"
          data-testid="datasource-alert-success"
        >
          {successMessage}
        </div>
      )}
      {recentlyRejected && onUndoRejection && (
        <div
          className="rounded-md bg-muted p-3 text-sm mb-4 flex items-center justify-between"
          data-testid="datasource-alert-undo"
        >
          <span>Suggestion rejected</span>
          <button
            onClick={onUndoRejection}
            className="text-primary underline text-sm"
            data-testid="datasource-undo-button"
          >
            Undo
          </button>
        </div>
      )}
    </>
  );
};
