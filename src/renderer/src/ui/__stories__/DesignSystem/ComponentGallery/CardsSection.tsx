// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

export const CardsSection: React.FC = () => (
  <div className="space-y-4">
    <h3
      className="text-lg font-semibold"
      style={{ color: 'var(--foreground)' }}
    >
      Cards
    </h3>
    <div className="grid grid-cols-3 gap-4">
      <div
        className="rounded-xl p-5"
        style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
      >
        <p
          className="text-sm font-semibold"
          style={{ color: 'var(--foreground)' }}
        >
          Default Card
        </p>
        <p
          className="text-xs mt-2"
          style={{ color: 'var(--muted-foreground)' }}
        >
          Standard card with border
        </p>
      </div>
      <div
        className="rounded-xl p-5"
        style={{
          background: 'var(--accent)',
          border: '1px solid var(--border)',
        }}
      >
        <p
          className="text-sm font-semibold"
          style={{ color: 'var(--foreground)' }}
        >
          Hover Card
        </p>
        <p
          className="text-xs mt-2"
          style={{ color: 'var(--muted-foreground)' }}
        >
          Highlighted on hover
        </p>
      </div>
      <div
        className="rounded-xl p-5"
        style={{
          background: 'var(--card)',
          border: '1px solid var(--border)',
          boxShadow: '0 4px 12px rgba(30,61,89,0.1)',
        }}
      >
        <p
          className="text-sm font-semibold"
          style={{ color: 'var(--foreground)' }}
        >
          Elevated Card
        </p>
        <p
          className="text-xs mt-2"
          style={{ color: 'var(--muted-foreground)' }}
        >
          With shadow elevation
        </p>
      </div>
    </div>
  </div>
);
