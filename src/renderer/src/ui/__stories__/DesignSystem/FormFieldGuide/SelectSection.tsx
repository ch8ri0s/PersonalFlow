// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { StateLabel, fieldBase } from './shared';

export const SelectSection: React.FC = () => (
  <div className="space-y-4">
    <h3
      className="text-lg font-semibold"
      style={{ color: 'var(--foreground)' }}
    >
      Select / Dropdown
    </h3>
    <div className="grid grid-cols-2 gap-6">
      <div>
        <StateLabel label="Default" />
        <select
          style={{
            ...fieldBase,
            background: 'var(--input-background)',
            border: '1px solid var(--border)',
            color: 'var(--foreground)',
          }}
        >
          <option>Select entity type...</option>
          <option>Contact</option>
          <option>Company</option>
        </select>
      </div>
      <div>
        <StateLabel label="Selected" />
        <select
          defaultValue="Contact"
          style={{
            ...fieldBase,
            background: 'var(--input-background)',
            border: '1px solid var(--border)',
            color: 'var(--foreground)',
          }}
        >
          <option>Contact</option>
          <option>Company</option>
        </select>
      </div>
    </div>
  </div>
);
