// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { ChangeHighlighter } from '../ChangeHighlighter';
import { ConfidenceIndicator } from '../ConfidenceIndicator';

interface EnhancementResult {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  confidence: number;
}

interface PortalSuggestedTabProps {
  enhancementResults: EnhancementResult[];
  onFieldAccept?: (field: string, value: any) => void;
  onFieldReject?: (field: string) => void;
  colors: Record<string, string>;
  'data-testid'?: string;
}

export const PortalSuggestedTab: React.FC<PortalSuggestedTabProps> = ({
  enhancementResults,
  onFieldAccept,
  onFieldReject,
  colors,
  'data-testid': dataTestId,
}) => {
  return (
    <div data-testid={dataTestId}>
      <h3
        style={{
          fontSize: '16px',
          fontWeight: 600,
          marginBottom: '16px',
          color: colors.foreground,
        }}
      >
        Suggested Enhancements
      </h3>
      {enhancementResults.length === 0 ? (
        <div
          style={{
            textAlign: 'center',
            padding: '40px 20px',
            color: colors.mutedForeground,
          }}
        >
          <div style={{ fontSize: '48px', marginBottom: '16px' }}>✨</div>
          <p>No enhancements available yet.</p>
          <p style={{ fontSize: '14px', marginTop: '8px' }}>
            AI is analyzing your contact data...
          </p>
        </div>
      ) : (
        <div>
          {enhancementResults.map((result) => (
            <div
              key={result.field}
              style={{
                padding: '16px',
                border: `1px solid ${colors.border}`,
                borderRadius: '8px',
                marginBottom: '12px',
                backgroundColor: colors.card,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '8px',
                }}
              >
                <span
                  style={{
                    fontWeight: 600,
                    color: colors.foreground,
                    textTransform: 'capitalize',
                  }}
                >
                  {result.field.replace(/_/g, ' ')}
                </span>
                <ConfidenceIndicator score={result.confidence} />
              </div>
              <ChangeHighlighter
                original={{ [result.field]: result.oldValue }}
                enhanced={{ [result.field]: result.newValue }}
              />
              <div
                style={{
                  display: 'flex',
                  gap: '8px',
                  marginTop: '12px',
                }}
              >
                <button
                  onClick={() => onFieldAccept?.(result.field, result.newValue)}
                  style={{
                    padding: '6px 12px',
                    backgroundColor: colors.primary,
                    color: colors.primaryForeground,
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    fontSize: '12px',
                    fontWeight: 500,
                  }}
                >
                  Accept
                </button>
                <button
                  onClick={() => onFieldReject?.(result.field)}
                  style={{
                    padding: '6px 12px',
                    backgroundColor: 'transparent',
                    color: colors.mutedForeground,
                    border: `1px solid ${colors.border}`,
                    borderRadius: '4px',
                    cursor: 'pointer',
                    fontSize: '12px',
                    fontWeight: 500,
                  }}
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
