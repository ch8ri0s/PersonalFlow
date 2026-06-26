// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

export const InteractiveSection: React.FC = () => (
  <>
    {/* Tooltips */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Tooltips
      </h3>
      <div className="relative inline-block">
        <button
          className="px-4 py-2 rounded-md text-sm font-medium"
          style={{
            background: 'var(--secondary)',
            color: 'var(--foreground)',
            border: '1px solid var(--border)',
          }}
        >
          Hover me
        </button>
        <div
          className="absolute -top-10 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-md text-xs font-medium text-white whitespace-nowrap"
          style={{ background: '#1E3D59' }}
        >
          Tooltip content
          <div
            className="absolute top-full left-1/2 -translate-x-1/2 w-0 h-0"
            style={{
              borderLeft: '4px solid transparent',
              borderRight: '4px solid transparent',
              borderTop: '4px solid #1E3D59',
            }}
          />
        </div>
      </div>
    </div>

    {/* Tabs */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Tabs
      </h3>
      <div>
        <div
          className="flex gap-0"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          {['Details', 'Activity', 'Relations'].map((tab, i) => (
            <button
              key={tab}
              className="px-4 py-2 text-sm font-medium -mb-px"
              style={{
                color: i === 0 ? '#FA9819' : 'var(--muted-foreground)',
                borderBottom:
                  i === 0 ? '2px solid #FA9819' : '2px solid transparent',
              }}
            >
              {tab}
            </button>
          ))}
        </div>
        <div
          className="p-4 text-sm"
          style={{ color: 'var(--muted-foreground)' }}
        >
          Tab content area
        </div>
      </div>
    </div>

    {/* Avatar */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Avatar
      </h3>
      <div className="flex items-center gap-4">
        {[
          { bg: '#1E3D59', text: 'JD' },
          { bg: '#FA9819', text: 'AB' },
          { bg: '#48749E', text: 'CX' },
        ].map((a) => (
          <div
            key={a.text}
            className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-semibold text-white"
            style={{ background: a.bg }}
          >
            {a.text}
          </div>
        ))}
        <div
          className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold"
          style={{
            background: 'var(--secondary)',
            color: 'var(--muted-foreground)',
          }}
        >
          ?
        </div>
      </div>
    </div>
  </>
);
