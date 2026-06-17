// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CheckCircle, XCircle, AlertTriangle, Info, Undo2 } from 'lucide-react';

export const ToastsSection: React.FC = () => (
  <div className="space-y-4">
    <h3
      className="text-lg font-semibold"
      style={{ color: 'var(--foreground)' }}
    >
      Toast Notifications
    </h3>
    <div className="space-y-3 max-w-md">
      {[
        {
          icon: <CheckCircle size={18} style={{ color: '#16a34a' }} />,
          text: 'Contact saved successfully',
        },
        {
          icon: <XCircle size={18} style={{ color: '#dc2626' }} />,
          text: 'Failed to save contact',
        },
        {
          icon: <AlertTriangle size={18} style={{ color: '#d97706' }} />,
          text: 'Duplicate contact detected',
        },
      ].map((t) => (
        <div
          key={t.text}
          className="flex items-center gap-3 p-3 rounded-lg"
          style={{
            background: 'var(--card)',
            border: '1px solid var(--border)',
            boxShadow: '0 4px 12px rgba(30,61,89,0.1)',
          }}
        >
          {t.icon}
          <span
            className="text-sm flex-1"
            style={{ color: 'var(--foreground)' }}
          >
            {t.text}
          </span>
        </div>
      ))}
      <div
        className="flex items-center gap-3 p-3 rounded-lg"
        style={{
          background: 'var(--card)',
          border: '1px solid var(--border)',
          boxShadow: '0 4px 12px rgba(30,61,89,0.1)',
        }}
      >
        <Info size={18} style={{ color: '#1E3D59' }} />
        <span className="text-sm flex-1" style={{ color: 'var(--foreground)' }}>
          Contact deleted
        </span>
        <button
          className="flex items-center gap-1 px-2 py-1 rounded text-xs font-medium"
          style={{ color: '#FA9819' }}
        >
          <Undo2 size={12} /> Undo
        </button>
      </div>
    </div>
  </div>
);
