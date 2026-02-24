// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { Contact } from '../../../types';

interface PortalFooterProps {
  enrichedContact?: Contact;
  onAccept: (contact: Contact) => void;
  onReject: () => void;
  colors: Record<string, string>;
  'data-testid'?: string;
}

export const PortalFooter: React.FC<PortalFooterProps> = ({
  enrichedContact,
  onAccept,
  onReject,
  colors,
  'data-testid': dataTestId,
}) => {
  return (
    <div
      data-testid={dataTestId}
      style={{
        padding: '20px',
        borderTop: `1px solid ${colors.border}`,
        backgroundColor: colors.card,
      }}
    >
      <div
        style={{
          display: 'flex',
          gap: '12px',
          justifyContent: 'flex-end',
        }}
      >
        <button
          data-testid={dataTestId ? `${dataTestId}-reject-all` : undefined}
          onClick={onReject}
          style={{
            padding: '10px 20px',
            backgroundColor: 'transparent',
            color: colors.mutedForeground,
            border: `1px solid ${colors.border}`,
            borderRadius: '6px',
            cursor: 'pointer',
            fontSize: '14px',
            fontWeight: 500,
            transition: 'all 0.2s ease',
          }}
        >
          Reject All
        </button>
        <button
          data-testid={dataTestId ? `${dataTestId}-accept-all` : undefined}
          onClick={() => enrichedContact && onAccept(enrichedContact)}
          disabled={!enrichedContact}
          style={{
            padding: '10px 20px',
            backgroundColor: colors.primary,
            color: colors.primaryForeground,
            border: 'none',
            borderRadius: '6px',
            cursor: enrichedContact ? 'pointer' : 'not-allowed',
            fontSize: '14px',
            fontWeight: 500,
            opacity: enrichedContact ? 1 : 0.5,
            transition: 'all 0.2s ease',
          }}
        >
          Accept All
        </button>
      </div>
    </div>
  );
};
