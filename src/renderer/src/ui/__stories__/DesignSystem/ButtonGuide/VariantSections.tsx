// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { ButtonRow, GuideSection, baseBtn } from './shared';

export const PrimaryCtaSection: React.FC = () => (
  <GuideSection title="Primary CTA (Orange)">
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
        style={{ background: '#FA9819', color: '#fff', padding: '0.5rem 1rem' }}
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
  </GuideSection>
);

export const SecondarySection: React.FC = () => (
  <GuideSection title="Secondary">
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
  </GuideSection>
);

export const GhostSection: React.FC = () => (
  <GuideSection title="Ghost">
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
  </GuideSection>
);

export const OutlineSection: React.FC = () => (
  <GuideSection title="Outline">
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
  </GuideSection>
);

export const DestructiveSection: React.FC = () => (
  <GuideSection title="Destructive">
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
  </GuideSection>
);

export const LinkSection: React.FC = () => (
  <GuideSection title="Link">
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
  </GuideSection>
);
