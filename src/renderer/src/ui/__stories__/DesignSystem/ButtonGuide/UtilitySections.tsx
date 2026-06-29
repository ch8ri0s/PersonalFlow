// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Plus, Edit2, X, Search, Loader2 } from 'lucide-react';
import { ButtonRow, GuideSection, baseBtn } from './shared';

export const SizesSection: React.FC = () => (
  <GuideSection title="Sizes">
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
  </GuideSection>
);

export const IconButtonsSection: React.FC = () => (
  <GuideSection title="Icon Buttons">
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
  </GuideSection>
);

export const LoadingStateSection: React.FC = () => (
  <GuideSection title="Loading State">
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
  </GuideSection>
);

export const ButtonGroupsSection: React.FC = () => (
  <GuideSection title="Button Groups">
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
  </GuideSection>
);
