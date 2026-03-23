/* eslint-disable max-lines */
// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CheckCircle, XCircle, AlertTriangle, Info, Undo2 } from 'lucide-react';

const CardsSection: React.FC = () => (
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

const BadgesSection: React.FC = () => (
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

const DialogSection: React.FC = () => (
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

const InteractiveSection: React.FC = () => (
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

const ToastsSection: React.FC = () => (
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

const ConfidenceSection: React.FC = () => (
  <div className="space-y-4">
    <h3
      className="text-lg font-semibold"
      style={{ color: 'var(--foreground)' }}
    >
      Confidence Indicators
    </h3>
    <div className="flex gap-6">
      {[
        { color: '#16a34a', label: 'High confidence' },
        { color: '#FA9819', label: 'Medium confidence' },
        { color: '#dc2626', label: 'Low confidence' },
      ].map((c) => (
        <div key={c.label} className="flex items-center gap-2">
          <div
            className="w-2 h-2 rounded-full"
            style={{ background: c.color }}
          />
          <span className="text-sm" style={{ color: 'var(--foreground)' }}>
            {c.label}
          </span>
        </div>
      ))}
    </div>
  </div>
);

export const ComponentGallery: React.FC = () => (
  <div className="p-8 max-w-5xl mx-auto space-y-12">
    <div className="space-y-2">
      <p
        className="text-sm font-semibold uppercase tracking-wider"
        style={{ color: '#FA9819' }}
      >
        Section 08
      </p>
      <h1 className="text-4xl font-bold" style={{ color: 'var(--foreground)' }}>
        Component Patterns
      </h1>
    </div>
    <CardsSection />
    <BadgesSection />
    <DialogSection />
    <InteractiveSection />
    <ToastsSection />
    <ConfidenceSection />
  </div>
);
