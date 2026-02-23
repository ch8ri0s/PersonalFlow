// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

interface PortalHeaderProps {
  onClose: () => void;
  colors: Record<string, string>;
  'data-testid'?: string;
}

export const PortalHeader: React.FC<PortalHeaderProps> = ({
  onClose,
  colors,
  'data-testid': dataTestId,
}) => {
  return (
    <div
      data-testid={dataTestId}
      className="enhancement-sidebar__header"
      style={{
        display: 'flex',
        alignItems: 'center',
        padding: '16px 20px',
        borderBottom: `1px solid ${colors.border}`,
        backgroundColor: colors.primary,
        color: colors.primaryForeground,
      }}
    >
      <span
        className="magic-wand-icon"
        role="img"
        aria-label="AI Assistant"
        style={{
          color: colors.primary,
          fontSize: '22px',
          marginRight: '12px',
        }}
      >
        ✨
      </span>
      <span
        className="enhancement-sidebar__title"
        style={{
          fontWeight: 600,
          fontSize: '18px',
          color: colors.foreground,
          flexGrow: 1,
        }}
      >
        AI Contact Enhancement
      </span>
      <button
        className="enhancement-sidebar__close"
        onClick={onClose}
        aria-label="Close sidebar"
        style={{
          width: '32px',
          height: '32px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: '50%',
          border: 'none',
          background: 'transparent',
          cursor: 'pointer',
          fontSize: '24px',
          color: colors.mutedForeground,
          transition: 'all 0.2s ease',
        }}
        onMouseOver={(e) => {
          e.currentTarget.style.backgroundColor = colors.muted;
          e.currentTarget.style.color = colors.foreground;
        }}
        onMouseOut={(e) => {
          e.currentTarget.style.backgroundColor = 'transparent';
          e.currentTarget.style.color = colors.mutedForeground;
        }}
      >
        ×
      </button>
    </div>
  );
};
