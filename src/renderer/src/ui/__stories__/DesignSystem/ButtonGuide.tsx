/* eslint-disable max-lines */
/* eslint-disable max-lines-per-function */
// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Plus, Edit2, X, Search, Loader2 } from 'lucide-react';

const ButtonRow: React.FC<{
  label: string;
  children: React.ReactNode;
}> = ({ label, children }) => (
  <div
    className="flex items-center gap-4 py-3"
    style={{ borderBottom: '1px solid var(--border)' }}
  >
    <div className="w-28 shrink-0">
      <p
        className="text-xs font-medium"
        style={{ color: 'var(--muted-foreground)' }}
      >
        {label}
      </p>
    </div>
    <div className="flex items-center gap-3 flex-wrap">{children}</div>
  </div>
);

const baseBtn =
  'inline-flex items-center justify-center gap-2 rounded-[var(--radius)] text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50';

export const ButtonGuide: React.FC = () => (
  <div className="p-8 max-w-5xl mx-auto space-y-12">
    <div className="space-y-2">
      <p
        className="text-sm font-semibold uppercase tracking-wider"
        style={{ color: '#FA9819' }}
      >
        Section 05
      </p>
      <h1 className="text-4xl font-bold" style={{ color: 'var(--foreground)' }}>
        Buttons
      </h1>
    </div>

    {/* Primary CTA (Orange) */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Primary CTA (Orange)
      </h3>
      <p className="text-sm" style={{ color: 'var(--muted-foreground)' }}>
        The main action button. Maps to{' '}
        <code
          className="font-mono text-xs px-1 py-0.5 rounded"
          style={{ background: 'var(--secondary)' }}
        >
          btn-action
        </code>{' '}
        which now resolves to orange via CSS variables.
      </p>
      <ButtonRow label="Default">
        <button
          className={baseBtn}
          style={{
            background: '#FA9819',
            color: '#fff',
            padding: '0.5rem 1rem',
          }}
        >
          Add Contact
        </button>
        <button
          className={baseBtn}
          style={{
            background: '#FA9819',
            color: '#fff',
            padding: '0.625rem 1.25rem',
          }}
        >
          Save Changes
        </button>
        <button
          className={baseBtn}
          style={{
            background: '#FA9819',
            color: '#fff',
            padding: '0.75rem 1.5rem',
          }}
        >
          Create Company
        </button>
      </ButtonRow>
      <ButtonRow label="Hover">
        <button
          className={baseBtn}
          style={{
            background: '#E88A0F',
            color: '#fff',
            padding: '0.625rem 1.25rem',
          }}
        >
          Hovered State
        </button>
      </ButtonRow>
      <ButtonRow label="Focus">
        <button
          className={baseBtn}
          style={{
            background: '#FA9819',
            color: '#fff',
            padding: '0.625rem 1.25rem',
            boxShadow: '0 0 0 2px var(--ring)',
          }}
        >
          Focused State
        </button>
      </ButtonRow>
      <ButtonRow label="Disabled">
        <button
          className={baseBtn}
          style={{
            background: '#FA9819',
            color: '#fff',
            padding: '0.625rem 1.25rem',
            opacity: 0.5,
          }}
          disabled
        >
          Disabled
        </button>
      </ButtonRow>
    </div>

    {/* Secondary */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Secondary
      </h3>
      <ButtonRow label="States">
        <button
          className={baseBtn}
          style={{
            background: 'var(--secondary)',
            color: 'var(--secondary-foreground)',
            border: '1px solid var(--border)',
            padding: '0.625rem 1.25rem',
          }}
        >
          Default
        </button>
        <button
          className={baseBtn}
          style={{
            background: 'var(--accent)',
            color: 'var(--accent-foreground)',
            border: '1px solid var(--border)',
            padding: '0.625rem 1.25rem',
          }}
        >
          Hovered
        </button>
        <button
          className={baseBtn}
          style={{
            background: 'var(--secondary)',
            color: 'var(--secondary-foreground)',
            border: '1px solid var(--border)',
            padding: '0.625rem 1.25rem',
            boxShadow: '0 0 0 2px var(--ring)',
          }}
        >
          Focused
        </button>
        <button
          className={baseBtn}
          style={{
            background: 'var(--secondary)',
            color: 'var(--secondary-foreground)',
            border: '1px solid var(--border)',
            padding: '0.625rem 1.25rem',
            opacity: 0.5,
          }}
          disabled
        >
          Disabled
        </button>
      </ButtonRow>
    </div>

    {/* Ghost */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Ghost
      </h3>
      <ButtonRow label="States">
        <button
          className={baseBtn}
          style={{
            background: 'transparent',
            color: 'var(--foreground)',
            padding: '0.625rem 1.25rem',
          }}
        >
          Default
        </button>
        <button
          className={baseBtn}
          style={{
            background: 'var(--accent)',
            color: 'var(--accent-foreground)',
            padding: '0.625rem 1.25rem',
          }}
        >
          Hovered
        </button>
        <button
          className={baseBtn}
          style={{
            background: 'transparent',
            color: 'var(--foreground)',
            padding: '0.625rem 1.25rem',
            boxShadow: '0 0 0 2px var(--ring)',
          }}
        >
          Focused
        </button>
        <button
          className={baseBtn}
          style={{
            background: 'transparent',
            color: 'var(--foreground)',
            padding: '0.625rem 1.25rem',
            opacity: 0.5,
          }}
          disabled
        >
          Disabled
        </button>
      </ButtonRow>
    </div>

    {/* Outline */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Outline
      </h3>
      <ButtonRow label="States">
        <button
          className={baseBtn}
          style={{
            background: 'transparent',
            color: 'var(--foreground)',
            border: '1px solid var(--border)',
            padding: '0.625rem 1.25rem',
          }}
        >
          Default
        </button>
        <button
          className={baseBtn}
          style={{
            background: 'var(--accent)',
            color: 'var(--accent-foreground)',
            border: '1px solid var(--border)',
            padding: '0.625rem 1.25rem',
          }}
        >
          Hovered
        </button>
      </ButtonRow>
    </div>

    {/* Destructive */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Destructive
      </h3>
      <ButtonRow label="States">
        <button
          className={baseBtn}
          style={{
            background: '#d4183d',
            color: '#fff',
            padding: '0.625rem 1.25rem',
          }}
        >
          Delete Contact
        </button>
        <button
          className={baseBtn}
          style={{
            background: '#b91c1c',
            color: '#fff',
            padding: '0.625rem 1.25rem',
          }}
        >
          Hovered
        </button>
        <button
          className={baseBtn}
          style={{
            background: '#d4183d',
            color: '#fff',
            padding: '0.625rem 1.25rem',
            opacity: 0.5,
          }}
          disabled
        >
          Disabled
        </button>
      </ButtonRow>
    </div>

    {/* Link */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Link
      </h3>
      <ButtonRow label="States">
        <button
          className={baseBtn}
          style={{
            background: 'transparent',
            color: '#FA9819',
            padding: '0.625rem 0',
            textDecoration: 'underline',
            textUnderlineOffset: '4px',
          }}
        >
          View All Contacts
        </button>
      </ButtonRow>
    </div>

    {/* Sizes */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Sizes
      </h3>
      <ButtonRow label="All Sizes">
        <button
          className={baseBtn}
          style={{
            background: '#FA9819',
            color: '#fff',
            padding: '0.375rem 0.75rem',
            fontSize: '0.75rem',
          }}
        >
          Small
        </button>
        <button
          className={baseBtn}
          style={{
            background: '#FA9819',
            color: '#fff',
            padding: '0.625rem 1.25rem',
            fontSize: '0.875rem',
          }}
        >
          Default
        </button>
        <button
          className={baseBtn}
          style={{
            background: '#FA9819',
            color: '#fff',
            padding: '0.75rem 2rem',
            fontSize: '1rem',
          }}
        >
          Large
        </button>
        <button
          className={baseBtn}
          style={{
            background: '#FA9819',
            color: '#fff',
            padding: '0.625rem',
            width: '2.5rem',
            height: '2.5rem',
          }}
        >
          <Plus size={16} />
        </button>
      </ButtonRow>
    </div>

    {/* Icon Buttons */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Icon Buttons
      </h3>
      <ButtonRow label="Common icons">
        <button
          className={baseBtn}
          style={{
            background: 'var(--secondary)',
            border: '1px solid var(--border)',
            padding: '0.5rem',
            width: '2.25rem',
            height: '2.25rem',
          }}
          aria-label="Add"
        >
          <Plus size={16} style={{ color: 'var(--foreground)' }} />
        </button>
        <button
          className={baseBtn}
          style={{
            background: 'var(--secondary)',
            border: '1px solid var(--border)',
            padding: '0.5rem',
            width: '2.25rem',
            height: '2.25rem',
          }}
          aria-label="Edit"
        >
          <Edit2 size={16} style={{ color: 'var(--foreground)' }} />
        </button>
        <button
          className={baseBtn}
          style={{
            background: 'var(--secondary)',
            border: '1px solid var(--border)',
            padding: '0.5rem',
            width: '2.25rem',
            height: '2.25rem',
          }}
          aria-label="Close"
        >
          <X size={16} style={{ color: 'var(--foreground)' }} />
        </button>
        <button
          className={baseBtn}
          style={{
            background: 'var(--secondary)',
            border: '1px solid var(--border)',
            padding: '0.5rem',
            width: '2.25rem',
            height: '2.25rem',
          }}
          aria-label="Search"
        >
          <Search size={16} style={{ color: 'var(--foreground)' }} />
        </button>
      </ButtonRow>
    </div>

    {/* Loading State */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Loading State
      </h3>
      <ButtonRow label="With spinner">
        <button
          className={baseBtn}
          style={{
            background: '#FA9819',
            color: '#fff',
            padding: '0.625rem 1.25rem',
          }}
          disabled
        >
          <Loader2 size={16} className="animate-spin" />
          Saving...
        </button>
        <button
          className={baseBtn}
          style={{
            background: 'var(--secondary)',
            color: 'var(--secondary-foreground)',
            border: '1px solid var(--border)',
            padding: '0.625rem 1.25rem',
          }}
          disabled
        >
          <Loader2
            size={16}
            className="animate-spin"
            style={{ color: 'var(--muted-foreground)' }}
          />
          Processing...
        </button>
      </ButtonRow>
    </div>

    {/* Button Groups */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Button Groups
      </h3>
      <ButtonRow label="Row of actions">
        <div className="flex gap-2">
          <button
            className={baseBtn}
            style={{
              background: '#FA9819',
              color: '#fff',
              padding: '0.625rem 1.25rem',
            }}
          >
            Save
          </button>
          <button
            className={baseBtn}
            style={{
              background: 'var(--secondary)',
              color: 'var(--secondary-foreground)',
              border: '1px solid var(--border)',
              padding: '0.625rem 1.25rem',
            }}
          >
            Cancel
          </button>
        </div>
        <span
          className="text-xs px-3"
          style={{ color: 'var(--muted-foreground)' }}
        >
          |
        </span>
        <div className="flex gap-2">
          <button
            className={baseBtn}
            style={{
              background: 'var(--secondary)',
              color: 'var(--secondary-foreground)',
              border: '1px solid var(--border)',
              padding: '0.625rem 1.25rem',
            }}
          >
            Export
          </button>
          <button
            className={baseBtn}
            style={{
              background: 'var(--secondary)',
              color: 'var(--secondary-foreground)',
              border: '1px solid var(--border)',
              padding: '0.625rem 1.25rem',
            }}
          >
            Import
          </button>
          <button
            className={baseBtn}
            style={{
              background: '#d4183d',
              color: '#fff',
              padding: '0.625rem 1.25rem',
            }}
          >
            Delete
          </button>
        </div>
      </ButtonRow>
    </div>
  </div>
);
