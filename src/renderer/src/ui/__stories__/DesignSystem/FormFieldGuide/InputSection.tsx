// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { StateLabel, fieldBase } from './shared';

export const InputSection: React.FC = () => (
  <div className="space-y-4">
    <h3
      className="text-lg font-semibold"
      style={{ color: 'var(--foreground)' }}
    >
      Input
    </h3>
    <div className="grid grid-cols-2 gap-6">
      <div>
        <StateLabel label="Default" />
        <input
          type="text"
          placeholder="Enter contact name..."
          readOnly
          style={{
            ...fieldBase,
            background: 'var(--input-background)',
            border: '1px solid var(--border)',
            color: 'var(--foreground)',
          }}
        />
      </div>
      <div>
        <StateLabel label="Focus" />
        <input
          type="text"
          defaultValue="John Doe"
          readOnly
          style={{
            ...fieldBase,
            background: 'var(--muted)',
            border: '1px solid transparent',
            color: 'var(--foreground)',
            boxShadow: '0 0 0 1px var(--ring)',
          }}
        />
      </div>
      <div>
        <StateLabel label="Error" />
        <input
          type="text"
          defaultValue="invalid-email"
          readOnly
          style={{
            ...fieldBase,
            background: 'var(--input-background)',
            border: '1px solid #dc2626',
            color: 'var(--foreground)',
          }}
        />
        <p className="text-xs mt-1" style={{ color: '#dc2626' }}>
          Please enter a valid email address
        </p>
      </div>
      <div>
        <StateLabel label="Disabled" />
        <input
          type="text"
          defaultValue="Locked field"
          disabled
          style={{
            ...fieldBase,
            background: 'var(--muted)',
            border: '1px solid var(--border)',
            color: 'var(--muted-foreground)',
            opacity: 0.5,
            cursor: 'not-allowed',
          }}
        />
      </div>
    </div>
  </div>
);
