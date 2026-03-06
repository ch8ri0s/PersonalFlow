/* eslint-disable max-lines */
// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Search } from 'lucide-react';

const StateLabel: React.FC<{ label: string }> = ({ label }) => (
  <p
    className="text-[11px] font-medium uppercase tracking-wider mb-1"
    style={{ color: 'var(--muted-foreground)' }}
  >
    {label}
  </p>
);

const fieldBase: React.CSSProperties = {
  width: '100%',
  padding: '0.625rem 0.75rem',
  borderRadius: 'var(--radius)',
  fontSize: '0.875rem',
  fontFamily: 'inherit',
  transition: 'all 0.2s',
};

const InputSection: React.FC = () => (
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

const TextareaSection: React.FC = () => (
  <div className="space-y-4">
    <h3
      className="text-lg font-semibold"
      style={{ color: 'var(--foreground)' }}
    >
      Textarea
    </h3>
    <div className="grid grid-cols-2 gap-6">
      <div>
        <StateLabel label="Default" />
        <textarea
          placeholder="Add notes..."
          rows={3}
          readOnly
          style={{
            ...fieldBase,
            background: 'var(--input-background)',
            border: '1px solid var(--border)',
            color: 'var(--foreground)',
            resize: 'vertical' as const,
          }}
        />
      </div>
      <div>
        <StateLabel label="Filled" />
        <textarea
          defaultValue="Met at the conference in Berlin. Follow up next week."
          rows={3}
          readOnly
          style={{
            ...fieldBase,
            background: 'var(--input-background)',
            border: '1px solid var(--border)',
            color: 'var(--foreground)',
            resize: 'vertical' as const,
          }}
        />
      </div>
    </div>
  </div>
);

const SelectSection: React.FC = () => (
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

const ToggleControls: React.FC = () => (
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

const SearchInputSection: React.FC = () => (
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

const FormLayoutSection: React.FC = () => (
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

export const FormFieldGuide: React.FC = () => (
  <div className="p-8 max-w-5xl mx-auto space-y-12">
    <div className="space-y-2">
      <p
        className="text-sm font-semibold uppercase tracking-wider"
        style={{ color: '#FA9819' }}
      >
        Section 06
      </p>
      <h1 className="text-4xl font-bold" style={{ color: 'var(--foreground)' }}>
        Text Fields & Forms
      </h1>
    </div>
    <InputSection />
    <TextareaSection />
    <SelectSection />
    <ToggleControls />
    <SearchInputSection />
    <FormLayoutSection />
  </div>
);
