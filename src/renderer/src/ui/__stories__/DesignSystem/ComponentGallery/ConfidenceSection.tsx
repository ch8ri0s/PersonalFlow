// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

export const ConfidenceSection: React.FC = () => (
  <div className="space-y-4">
    <h3
      className="text-lg font-semibold"
      style={{ color: 'var(--foreground)' }}
    >
      Confidence Indicators
    </h3>
    <div className="flex gap-6">
      {[
        { color: '#16a34a', label: 'High confidence' },
        { color: '#FA9819', label: 'Medium confidence' },
        { color: '#dc2626', label: 'Low confidence' },
      ].map((c) => (
        <div key={c.label} className="flex items-center gap-2">
          <div
            className="w-2 h-2 rounded-full"
            style={{ background: c.color }}
          />
          <span className="text-sm" style={{ color: 'var(--foreground)' }}>
            {c.label}
          </span>
        </div>
      ))}
    </div>
  </div>
);
