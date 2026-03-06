/* eslint-disable max-lines-per-function */
// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

const sizeScale = [
  { label: 'Display', size: '3rem', weight: 700, sample: 'PersonalFLOW' },
  { label: 'H1', size: '2.25rem', weight: 700, sample: 'Contact Overview' },
  { label: 'H2', size: '1.875rem', weight: 600, sample: 'Recent Activity' },
  { label: 'H3', size: '1.5rem', weight: 600, sample: 'Employment History' },
  { label: 'H4', size: '1.25rem', weight: 500, sample: 'Quick Actions' },
  { label: 'H5', size: '1.125rem', weight: 500, sample: 'Contact Details' },
  {
    label: 'Body',
    size: '1rem',
    weight: 400,
    sample:
      'The quick brown fox jumps over the lazy dog. Pack my box with five dozen liquor jugs.',
  },
  {
    label: 'Body SM',
    size: '0.875rem',
    weight: 400,
    sample:
      'Secondary text used for descriptions, help text, and supporting content.',
  },
  {
    label: 'Caption',
    size: '0.75rem',
    weight: 500,
    sample: 'LAST UPDATED 2 HOURS AGO',
  },
  { label: 'Overline', size: '0.625rem', weight: 600, sample: 'SECTION LABEL' },
];

const weights = [
  { weight: 400, label: 'Regular' },
  { weight: 500, label: 'Medium' },
  { weight: 600, label: 'SemiBold' },
  { weight: 700, label: 'Bold' },
];

export const TypographySamples: React.FC = () => (
  <div className="p-8 max-w-5xl mx-auto space-y-12">
    <div className="space-y-2">
      <p
        className="text-sm font-semibold uppercase tracking-wider"
        style={{ color: '#FA9819' }}
      >
        Section 04
      </p>
      <h1 className="text-4xl font-bold" style={{ color: 'var(--foreground)' }}>
        Typography
      </h1>
    </div>

    {/* Rethink Sans specimen */}
    <div className="space-y-6">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Rethink Sans — Primary Typeface
      </h3>
      <div
        className="rounded-xl p-6 space-y-1"
        style={{
          background: 'var(--secondary)',
          border: '1px solid var(--border)',
        }}
      >
        <p
          className="text-6xl font-bold"
          style={{
            fontFamily: "'Rethink Sans', sans-serif",
            color: 'var(--foreground)',
          }}
        >
          Aa
        </p>
        <p
          className="text-lg"
          style={{
            fontFamily: "'Rethink Sans', sans-serif",
            color: 'var(--muted-foreground)',
          }}
        >
          ABCDEFGHIJKLMNOPQRSTUVWXYZ
        </p>
        <p
          className="text-lg"
          style={{
            fontFamily: "'Rethink Sans', sans-serif",
            color: 'var(--muted-foreground)',
          }}
        >
          abcdefghijklmnopqrstuvwxyz
        </p>
        <p
          className="text-lg"
          style={{
            fontFamily: "'Rethink Sans', sans-serif",
            color: 'var(--muted-foreground)',
          }}
        >
          0123456789 !@#$%^&*()
        </p>
      </div>

      {/* Weights */}
      <div className="grid grid-cols-4 gap-4">
        {weights.map((w) => (
          <div
            key={w.weight}
            className="rounded-lg p-4"
            style={{
              background: 'var(--secondary)',
              border: '1px solid var(--border)',
            }}
          >
            <p
              className="text-2xl"
              style={{
                fontWeight: w.weight,
                fontFamily: "'Rethink Sans', sans-serif",
                color: 'var(--foreground)',
              }}
            >
              Rethink
            </p>
            <p
              className="text-xs mt-1"
              style={{ color: 'var(--muted-foreground)' }}
            >
              {w.label} ({w.weight})
            </p>
          </div>
        ))}
      </div>
    </div>

    {/* Hedvig Letters Serif specimen */}
    <div className="space-y-6">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Hedvig Letters Serif — Display Typeface
      </h3>
      <div
        className="rounded-xl p-6 space-y-1"
        style={{
          background: 'var(--secondary)',
          border: '1px solid var(--border)',
        }}
      >
        <p
          className="text-6xl"
          style={{
            fontFamily: "'Hedvig Letters Serif', Georgia, serif",
            color: 'var(--foreground)',
          }}
        >
          Aa
        </p>
        <p
          className="text-lg"
          style={{
            fontFamily: "'Hedvig Letters Serif', Georgia, serif",
            color: 'var(--muted-foreground)',
          }}
        >
          ABCDEFGHIJKLMNOPQRSTUVWXYZ
        </p>
        <p
          className="text-lg"
          style={{
            fontFamily: "'Hedvig Letters Serif', Georgia, serif",
            color: 'var(--muted-foreground)',
          }}
        >
          abcdefghijklmnopqrstuvwxyz
        </p>
        <p
          className="text-lg"
          style={{
            fontFamily: "'Hedvig Letters Serif', Georgia, serif",
            color: 'var(--muted-foreground)',
          }}
        >
          0123456789 !@#$%^&*()
        </p>
      </div>
    </div>

    {/* Size scale */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Type Scale
      </h3>
      <div className="space-y-2">
        {sizeScale.map((s) => (
          <div
            key={s.label}
            className="flex items-baseline gap-4 py-3"
            style={{ borderBottom: '1px solid var(--border)' }}
          >
            <div className="w-20 shrink-0">
              <p
                className="text-xs font-medium"
                style={{ color: 'var(--muted-foreground)' }}
              >
                {s.label}
              </p>
              <p
                className="font-mono text-[10px]"
                style={{ color: 'var(--muted-foreground)' }}
              >
                {s.size}
              </p>
            </div>
            <p
              style={{
                fontSize: s.size,
                fontWeight: s.weight,
                lineHeight: 1.3,
                color: 'var(--foreground)',
                fontFamily: "'Rethink Sans', sans-serif",
              }}
            >
              {s.sample}
            </p>
          </div>
        ))}
      </div>
    </div>
  </div>
);
