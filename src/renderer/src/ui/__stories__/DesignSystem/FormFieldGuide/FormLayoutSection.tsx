// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { fieldBase } from './shared';

export const FormLayoutSection: React.FC = () => (
  <div className="space-y-4">
    <h3
      className="text-lg font-semibold"
      style={{ color: 'var(--foreground)' }}
    >
      Form Layout Pattern
    </h3>
    <div
      className="rounded-xl p-6 space-y-4"
      style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
    >
      <div>
        <label
          className="block text-sm font-medium mb-1"
          style={{ color: 'var(--foreground)' }}
        >
          First Name *
        </label>
        <input
          type="text"
          defaultValue="John"
          readOnly
          style={{
            ...fieldBase,
            background: 'var(--input-background)',
            border: '1px solid var(--border)',
            color: 'var(--foreground)',
          }}
        />
        <p
          className="text-xs mt-1"
          style={{ color: 'var(--muted-foreground)' }}
        >
          The contact&apos;s given name
        </p>
      </div>
      <div>
        <label
          className="block text-sm font-medium mb-1"
          style={{ color: 'var(--foreground)' }}
        >
          Email *
        </label>
        <input
          type="text"
          defaultValue="invalid"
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
    </div>
  </div>
);
