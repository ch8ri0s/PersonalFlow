// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

export const BadgesSection: React.FC = () => (
  <div className="space-y-4">
    <h3
      className="text-lg font-semibold"
      style={{ color: 'var(--foreground)' }}
    >
      Badges
    </h3>
    <div className="flex flex-wrap gap-3">
      <span
        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium"
        style={{ background: '#FEF0DB', color: '#FA9819' }}
      >
        Primary
      </span>
      <span
        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium"
        style={{
          background: 'var(--secondary)',
          color: 'var(--secondary-foreground)',
        }}
      >
        Secondary
      </span>
      <span
        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium"
        style={{ background: '#dcfce7', color: '#16a34a' }}
      >
        Success
      </span>
      <span
        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium"
        style={{ background: '#fee2e2', color: '#dc2626' }}
      >
        Destructive
      </span>
      <span
        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium"
        style={{ background: '#DEEEFE', color: '#1E3D59' }}
      >
        Contact
      </span>
      <span
        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium"
        style={{ background: '#d1fae5', color: '#047857' }}
      >
        Company
      </span>
    </div>
  </div>
);
