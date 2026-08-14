// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

export const StateLabel: React.FC<{ label: string }> = ({ label }) => (
  <p
    className="text-[11px] font-medium uppercase tracking-wider mb-1"
    style={{ color: 'var(--muted-foreground)' }}
  >
    {label}
  </p>
);

export const fieldBase: React.CSSProperties = {
  width: '100%',
  padding: '0.625rem 0.75rem',
  borderRadius: 'var(--radius)',
  fontSize: '0.875rem',
  fontFamily: 'inherit',
  transition: 'all 0.2s',
};
