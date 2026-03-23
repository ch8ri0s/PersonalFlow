// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { ConfidenceIndicator } from '../ConfidenceIndicator';

interface EnhancementResult {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  confidence: number;
}

interface SuggestedUpdatesTabProps {
  enhancementResults: EnhancementResult[];
  acceptedFields: Record<string, boolean>;
  rejectedFields: Record<string, boolean>;
  onFieldAccept: (field: string, value: any) => void;
  onFieldReject: (field: string) => void;
  'data-testid'?: string;
}

export const SuggestedUpdatesTab: React.FC<SuggestedUpdatesTabProps> = ({
  enhancementResults,
  acceptedFields,
  rejectedFields,
  onFieldAccept,
  onFieldReject,
  'data-testid': dataTestId,
}) => {
  if (enhancementResults.length === 0) {
    return (
      <div
        data-testid={dataTestId ? `${dataTestId}-empty` : undefined}
        className="no-changes"
      >
        <p>No enhancement data available.</p>
        <p className="text-sm text-muted-foreground mt-2">
          Use the LinkedIn Search tab to find and scrape profile data.
        </p>
      </div>
    );
  }

  return (
    <div data-testid={dataTestId} className="enhancement-results">
      {enhancementResults.map((result) => (
        <div
          key={result.field}
          data-testid={
            dataTestId ? `${dataTestId}-result-${result.field}` : undefined
          }
          className={`enhancement-result ${
            acceptedFields[result.field]
              ? 'accepted'
              : rejectedFields[result.field]
                ? 'rejected'
                : ''
          }`}
        >
          <div className="enhancement-result-header">
            <div className="enhancement-field">
              {result.field.replace(/_/g, ' ')}
            </div>
            <ConfidenceIndicator score={result.confidence} size="small" />
          </div>

          <div className="enhancement-values">
            <div className="text-muted-foreground line-through text-sm">
              {result.oldValue || <em>Not set</em>}
            </div>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="arrow-icon"
            >
              <path d="M5 12h14"></path>
              <path d="M12 5l7 7-7 7"></path>
            </svg>
            <div className="new-value">
              {result.newValue || <em>Not set</em>}
            </div>
          </div>

          {!acceptedFields[result.field] && !rejectedFields[result.field] && (
            <div className="enhancement-actions">
              <button
                className="accept-btn bg-action-primary hover:bg-action-primary/90 text-primary-foreground"
                onClick={() => onFieldAccept(result.field, result.newValue)}
              >
                Accept
              </button>
              <button
                className="reject-btn"
                onClick={() => onFieldReject(result.field)}
              >
                Reject
              </button>
            </div>
          )}

          {acceptedFields[result.field] && (
            <div className="status-indicator accepted">Accepted</div>
          )}

          {rejectedFields[result.field] && (
            <div className="status-indicator rejected">Rejected</div>
          )}
        </div>
      ))}
    </div>
  );
};
