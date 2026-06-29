// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

export const ToggleControls: React.FC = () => (
  <>
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Switch
      </h3>
      <div className="flex gap-8">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-6 rounded-full relative"
            style={{ background: 'var(--switch-background)' }}
          >
            <div className="w-4 h-4 rounded-full bg-white absolute top-1 left-1" />
          </div>
          <span className="text-sm" style={{ color: 'var(--foreground)' }}>
            Off
          </span>
        </div>
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-6 rounded-full relative"
            style={{ background: '#FA9819' }}
          >
            <div className="w-4 h-4 rounded-full bg-white absolute top-1 right-1" />
          </div>
          <span className="text-sm" style={{ color: 'var(--foreground)' }}>
            On
          </span>
        </div>
      </div>
    </div>

    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Radio Group
      </h3>
      <div className="flex gap-6">
        {['All Contacts', 'Favorites', 'Recent'].map((label, i) => (
          <label key={label} className="flex items-center gap-2 cursor-pointer">
            <div
              className="w-4 h-4 rounded-full flex items-center justify-center"
              style={{
                border:
                  i === 0 ? '2px solid #FA9819' : '2px solid var(--border)',
              }}
            >
              {i === 0 && (
                <div
                  className="w-2 h-2 rounded-full"
                  style={{ background: '#FA9819' }}
                />
              )}
            </div>
            <span className="text-sm" style={{ color: 'var(--foreground)' }}>
              {label}
            </span>
          </label>
        ))}
      </div>
    </div>

    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Checkbox
      </h3>
      <div className="flex gap-6">
        <label className="flex items-center gap-2 cursor-pointer">
          <div
            className="w-4 h-4 rounded flex items-center justify-center"
            style={{ background: '#FA9819' }}
          >
            <svg
              className="w-3 h-3 text-white"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={3}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M5 13l4 4L19 7"
              />
            </svg>
          </div>
          <span className="text-sm" style={{ color: 'var(--foreground)' }}>
            Checked
          </span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <div
            className="w-4 h-4 rounded"
            style={{ border: '2px solid var(--border)' }}
          />
          <span className="text-sm" style={{ color: 'var(--foreground)' }}>
            Unchecked
          </span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <div
            className="w-4 h-4 rounded flex items-center justify-center"
            style={{ background: '#FA9819' }}
          >
            <div className="w-2 h-0.5 bg-white rounded" />
          </div>
          <span className="text-sm" style={{ color: 'var(--foreground)' }}>
            Indeterminate
          </span>
        </label>
      </div>
    </div>
  </>
);
