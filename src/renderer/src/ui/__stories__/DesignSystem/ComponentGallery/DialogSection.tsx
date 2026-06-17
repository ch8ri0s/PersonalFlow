// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

export const DialogSection: React.FC = () => (
  <div className="space-y-4">
    <h3
      className="text-lg font-semibold"
      style={{ color: 'var(--foreground)' }}
    >
      Dialog Structure
    </h3>
    <div
      className="rounded-xl overflow-hidden"
      style={{
        border: '1px solid var(--border)',
        boxShadow: '0 8px 32px rgba(30,61,89,0.15)',
      }}
    >
      <div
        className="p-6 space-y-1"
        style={{ borderBottom: '1px solid var(--border)' }}
      >
        <p
          className="text-base font-semibold"
          style={{ color: 'var(--foreground)' }}
        >
          Edit Employment
        </p>
        <p className="text-sm" style={{ color: 'var(--muted-foreground)' }}>
          Update job title and employment dates
        </p>
      </div>
      <div className="p-6" style={{ background: 'var(--card)' }}>
        <div>
          <label
            className="block text-sm font-medium mb-1"
            style={{ color: 'var(--foreground)' }}
          >
            Job Title
          </label>
          <input
            type="text"
            defaultValue="Software Engineer"
            readOnly
            className="w-full rounded-md px-3 py-2 text-sm"
            style={{
              background: 'var(--input-background)',
              border: '1px solid var(--border)',
              color: 'var(--foreground)',
            }}
          />
        </div>
      </div>
      <div
        className="p-4 flex justify-end gap-2"
        style={{
          background: 'var(--secondary)',
          borderTop: '1px solid var(--border)',
        }}
      >
        <button
          className="px-4 py-2 rounded-md text-sm font-medium"
          style={{
            background: 'transparent',
            color: 'var(--foreground)',
            border: '1px solid var(--border)',
          }}
        >
          Cancel
        </button>
        <button
          className="px-4 py-2 rounded-md text-sm font-medium text-white"
          style={{ background: '#FA9819' }}
        >
          Save
        </button>
      </div>
    </div>
  </div>
);
