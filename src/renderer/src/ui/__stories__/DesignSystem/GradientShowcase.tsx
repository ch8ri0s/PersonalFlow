// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

interface GradientCardProps {
  name: string;
  cssVar: string;
  gradient: string;
  usage: string;
}

const GradientCard: React.FC<GradientCardProps> = ({
  name,
  cssVar,
  gradient,
  usage,
}) => (
  <div
    className="rounded-xl overflow-hidden"
    style={{ border: '1px solid var(--border)' }}
  >
    <div style={{ background: gradient, height: '10rem' }} />
    <div className="p-4 space-y-1" style={{ background: 'var(--card)' }}>
      <p
        className="font-semibold text-sm"
        style={{ color: 'var(--foreground)' }}
      >
        {name}
      </p>
      <p
        className="font-mono text-[11px]"
        style={{ color: 'var(--muted-foreground)' }}
      >
        {cssVar}
      </p>
      <p className="text-xs mt-2" style={{ color: 'var(--muted-foreground)' }}>
        {usage}
      </p>
    </div>
  </div>
);

export const GradientShowcase: React.FC = () => (
  <div className="p-8 max-w-5xl mx-auto space-y-12">
    <div className="space-y-2">
      <p
        className="text-sm font-semibold uppercase tracking-wider"
        style={{ color: '#FA9819' }}
      >
        Section 03
      </p>
      <h1 className="text-4xl font-bold" style={{ color: 'var(--foreground)' }}>
        Gradients
      </h1>
    </div>

    <div className="grid grid-cols-2 gap-6">
      <GradientCard
        name="Hero"
        cssVar="--gradient-hero"
        gradient="radial-gradient(ellipse at top left, #FA9819, #FBC275, #FFF8EE)"
        usage="Hero sections, landing pages, feature highlights"
      />
      <GradientCard
        name="Atmosphere"
        cssVar="--gradient-atmosphere"
        gradient="linear-gradient(135deg, #B6C9CF, #C6EBF7 50%, #DEEEFE)"
        usage="Background accents, ambient lighting effects"
      />
      <GradientCard
        name="Ocean"
        cssVar="--gradient-ocean"
        gradient="linear-gradient(135deg, #10B981, #48749E 50%, #1E3D59)"
        usage="Success states, positive progress indicators"
      />
      <GradientCard
        name="Sky"
        cssVar="--gradient-sky"
        gradient="linear-gradient(135deg, #1E3D59, #48749E 50%, #DEEEFE)"
        usage="Headers, hero banners, brand-heavy sections"
      />
      <GradientCard
        name="Sidebar"
        cssVar="--gradient-sidebar"
        gradient="linear-gradient(180deg, #F4F6F8, color-mix(in oklab, #DEEEFE 15%, #F4F6F8))"
        usage="Sidebar background, subtle navigation chrome"
      />
      <GradientCard
        name="Toolbar Border"
        cssVar="--gradient-toolbar-border"
        gradient="linear-gradient(to right, #C6EBF7, transparent)"
        usage="Toolbar bottom borders, section dividers"
      />
    </div>

    {/* Applied examples */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Applied Examples
      </h3>

      {/* Sidebar mockup */}
      <div className="flex gap-6">
        <div
          className="w-64 rounded-xl p-4 space-y-3"
          style={{
            background: 'var(--gradient-sidebar)',
            border: '1px solid var(--border)',
            height: 300,
          }}
        >
          <div
            className="flex items-center gap-2 px-2 pb-3"
            style={{ borderBottom: '1px solid var(--border)' }}
          >
            <div
              className="w-7 h-7 rounded-lg flex items-center justify-center"
              style={{ background: '#FA9819' }}
            >
              <span className="text-xs font-bold text-white">P</span>
            </div>
            <span
              className="text-sm font-medium"
              style={{ color: 'var(--foreground)' }}
            >
              PersonalFLOW
            </span>
          </div>
          {['Contacts', 'Companies', 'Pipeline', 'Network'].map((item) => (
            <div
              key={item}
              className="px-3 py-2 rounded-md text-sm"
              style={{
                color: 'var(--foreground)',
                background:
                  item === 'Contacts' ? 'var(--accent)' : 'transparent',
              }}
            >
              {item}
            </div>
          ))}
        </div>

        {/* Toolbar border example */}
        <div
          className="flex-1 rounded-xl overflow-hidden"
          style={{ border: '1px solid var(--border)' }}
        >
          <div className="p-4" style={{ background: 'var(--card)' }}>
            <div
              className="flex items-center justify-between pb-3"
              style={{
                borderBottom: '2px solid transparent',
                borderImage: 'var(--gradient-toolbar-border) 1',
              }}
            >
              <span
                className="text-sm font-medium"
                style={{ color: 'var(--foreground)' }}
              >
                Toolbar with gradient border
              </span>
              <div
                className="px-3 py-1 rounded-md text-xs text-white"
                style={{ background: '#FA9819' }}
              >
                Action
              </div>
            </div>
            <div
              className="mt-4 p-8 rounded-lg"
              style={{ background: 'var(--gradient-graph-canvas)' }}
            >
              <p
                className="text-sm text-center"
                style={{ color: 'var(--muted-foreground)' }}
              >
                Graph canvas with radial gradient
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
);
