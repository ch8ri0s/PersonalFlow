/* eslint-disable max-lines-per-function */
// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

const brandKeywords = [
  { word: 'Privacy-focused', description: 'Your data stays on your device' },
  {
    word: 'Professional',
    description: 'Built for serious business relationships',
  },
  { word: 'Precise', description: 'Knowledge Graph-first architecture' },
  {
    word: 'Local-first',
    description: 'No cloud dependency, full offline support',
  },
];

export const BrandOverview: React.FC = () => (
  <div className="p-8 max-w-4xl mx-auto space-y-12">
    {/* Section header */}
    <div className="space-y-2">
      <p
        className="text-sm font-semibold uppercase tracking-wider"
        style={{ color: '#FA9819' }}
      >
        Section 01
      </p>
      <h1 className="text-4xl font-bold" style={{ color: 'var(--foreground)' }}>
        Brand Identity
      </h1>
    </div>

    {/* Logo / App name display */}
    <div
      className="rounded-xl p-12 flex flex-col items-center gap-6"
      style={{ background: 'var(--gradient-sky)' }}
    >
      <div
        className="w-16 h-16 rounded-2xl flex items-center justify-center"
        style={{ background: '#FA9819' }}
      >
        <span className="text-3xl font-bold text-white">P</span>
      </div>
      <div className="text-center">
        <h2 className="text-3xl font-bold text-white">
          Personal<span style={{ color: '#FA9819' }}>FLOW</span>
        </h2>
        <p className="text-sm mt-2" style={{ color: '#C6EBF7' }}>
          Privacy-focused Desktop CRM
        </p>
      </div>
    </div>

    {/* Color identity summary */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Color Identity
      </h3>
      <div className="flex gap-4">
        <div className="flex-1 rounded-lg overflow-hidden">
          <div className="h-24" style={{ background: '#1E3D59' }} />
          <div className="p-3 text-sm" style={{ color: 'var(--foreground)' }}>
            <p className="font-semibold">Navy</p>
            <p
              className="font-mono text-xs"
              style={{ color: 'var(--muted-foreground)' }}
            >
              #1E3D59
            </p>
          </div>
        </div>
        <div className="flex-1 rounded-lg overflow-hidden">
          <div className="h-24" style={{ background: '#FA9819' }} />
          <div className="p-3 text-sm" style={{ color: 'var(--foreground)' }}>
            <p className="font-semibold">Orange</p>
            <p
              className="font-mono text-xs"
              style={{ color: 'var(--muted-foreground)' }}
            >
              #FA9819
            </p>
          </div>
        </div>
      </div>
    </div>

    {/* Brand personality */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Brand Personality
      </h3>
      <div className="grid grid-cols-2 gap-4">
        {brandKeywords.map((kw) => (
          <div
            key={kw.word}
            className="rounded-lg p-5"
            style={{
              background: 'var(--secondary)',
              border: '1px solid var(--border)',
            }}
          >
            <p
              className="font-semibold text-base"
              style={{ color: 'var(--foreground)' }}
            >
              {kw.word}
            </p>
            <p
              className="text-sm mt-1"
              style={{ color: 'var(--muted-foreground)' }}
            >
              {kw.description}
            </p>
          </div>
        ))}
      </div>
    </div>

    {/* Typography identity */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Typography Identity
      </h3>
      <div className="flex gap-6">
        <div
          className="flex-1 rounded-lg p-6"
          style={{
            background: 'var(--secondary)',
            border: '1px solid var(--border)',
          }}
        >
          <p
            className="text-2xl font-bold"
            style={{
              fontFamily: "'Rethink Sans', sans-serif",
              color: 'var(--foreground)',
            }}
          >
            Rethink Sans
          </p>
          <p
            className="text-sm mt-2"
            style={{ color: 'var(--muted-foreground)' }}
          >
            Primary typeface for UI, headings, and body text
          </p>
        </div>
        <div
          className="flex-1 rounded-lg p-6"
          style={{
            background: 'var(--secondary)',
            border: '1px solid var(--border)',
          }}
        >
          <p
            className="text-2xl font-bold"
            style={{
              fontFamily: "'Hedvig Letters Serif', Georgia, serif",
              color: 'var(--foreground)',
            }}
          >
            Hedvig Letters Serif
          </p>
          <p
            className="text-sm mt-2"
            style={{ color: 'var(--muted-foreground)' }}
          >
            Display typeface for special accents and emphasis
          </p>
        </div>
      </div>
    </div>
  </div>
);
