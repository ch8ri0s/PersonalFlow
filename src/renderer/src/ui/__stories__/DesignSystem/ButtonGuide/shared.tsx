// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

export const baseBtn =
  'inline-flex items-center justify-center gap-2 rounded-[var(--radius)] text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50';

export const ButtonRow: React.FC<{
  label: string;
  children: React.ReactNode;
}> = ({ label, children }) => (
  <div
    className="flex items-center gap-4 py-3"
    style={{ borderBottom: '1px solid var(--border)' }}
  >
    <div className="w-28 shrink-0">
      <p
        className="text-xs font-medium"
        style={{ color: 'var(--muted-foreground)' }}
      >
        {label}
      </p>
    </div>
    <div className="flex items-center gap-3 flex-wrap">{children}</div>
  </div>
);

export const GuideSection: React.FC<{
  title: string;
  children: React.ReactNode;
}> = ({ title, children }) => (
  <div className="space-y-4">
    <h3
      className="text-lg font-semibold"
      style={{ color: 'var(--foreground)' }}
    >
      {title}
    </h3>
    {children}
  </div>
);
