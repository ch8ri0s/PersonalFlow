// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Search } from 'lucide-react';
import { StateLabel, fieldBase } from './shared';

export const SearchInputSection: React.FC = () => (
  <div className="space-y-4">
    <h3
      className="text-lg font-semibold"
      style={{ color: 'var(--foreground)' }}
    >
      Search Input
    </h3>
    <div className="grid grid-cols-2 gap-6">
      <div>
        <StateLabel label="Default" />
        <div className="relative">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--muted-foreground)' }}
          />
          <input
            type="text"
            placeholder="Search contacts..."
            readOnly
            style={{
              ...fieldBase,
              paddingLeft: '2.25rem',
              background: 'var(--input-background)',
              border: '1px solid var(--border)',
              color: 'var(--foreground)',
            }}
          />
        </div>
      </div>
      <div>
        <StateLabel label="Focus" />
        <div className="relative">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--foreground)' }}
          />
          <input
            type="text"
            defaultValue="John"
            readOnly
            style={{
              ...fieldBase,
              paddingLeft: '2.25rem',
              background: 'var(--muted)',
              border: '1px solid transparent',
              color: 'var(--foreground)',
              boxShadow: '0 0 0 1px var(--ring)',
            }}
          />
        </div>
      </div>
    </div>
  </div>
);
