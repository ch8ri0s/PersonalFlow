/* eslint-disable max-lines-per-function */
// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

interface SwatchProps {
  name: string;
  hex: string;
  cssVar?: string;
  textColor?: string;
}

const Swatch: React.FC<SwatchProps> = ({
  name,
  hex,
  cssVar,
  textColor = '#fff',
}) => (
  <div
    className="rounded-lg overflow-hidden"
    style={{ border: '1px solid var(--border)' }}
  >
    <div
      className="h-20 flex items-end p-3"
      style={{ background: hex, color: textColor }}
    >
      <span className="text-xs font-semibold">{name}</span>
    </div>
    <div className="p-2 space-y-0.5" style={{ background: 'var(--card)' }}>
      <p
        className="font-mono text-xs font-medium"
        style={{ color: 'var(--foreground)' }}
      >
        {hex}
      </p>
      {cssVar && (
        <p
          className="font-mono text-[10px]"
          style={{ color: 'var(--muted-foreground)' }}
        >
          {cssVar}
        </p>
      )}
    </div>
  </div>
);

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => (
  <div className="space-y-3">
    <h3
      className="text-base font-semibold"
      style={{ color: 'var(--foreground)' }}
    >
      {title}
    </h3>
    <div className="grid grid-cols-5 gap-3">{children}</div>
  </div>
);

export const ColorPalette: React.FC = () => (
  <div className="p-8 max-w-5xl mx-auto space-y-12">
    <div className="space-y-2">
      <p
        className="text-sm font-semibold uppercase tracking-wider"
        style={{ color: '#FA9819' }}
      >
        Section 02
      </p>
      <h1 className="text-4xl font-bold" style={{ color: 'var(--foreground)' }}>
        Color System
      </h1>
    </div>

    {/* Primary Palette */}
    <Section title="Primary Palette">
      <Swatch name="Navy" hex="#1E3D59" cssVar="--primary" />
      <Swatch name="Orange" hex="#FA9819" cssVar="--action-primary" />
      <Swatch
        name="White"
        hex="#FFFFFF"
        cssVar="--background"
        textColor="#1E3D59"
      />
      <Swatch
        name="Baby Blue"
        hex="#C6EBF7"
        cssVar="--color-brand-200"
        textColor="#1E3D59"
      />
      <Swatch name="Blue Tint" hex="#B6C9CF" textColor="#1E3D59" />
    </Section>

    {/* Secondary Palette */}
    <Section title="Secondary Palette">
      <Swatch name="Caption" hex="#48749E" cssVar="--muted-foreground" />
      <Swatch
        name="Sky Blue"
        hex="#DEEEFE"
        cssVar="--accent"
        textColor="#1E3D59"
      />
      <Swatch
        name="Off-blue"
        hex="#E8EBEF"
        cssVar="--secondary"
        textColor="#1E3D59"
      />
      <Swatch name="Deep Orange" hex="#CD4900" cssVar="--color-orange-600" />
      <Swatch name="Dark Navy" hex="#0C1420" cssVar="--color-gray-900" />
    </Section>

    {/* Orange Scale */}
    <Section title="Orange Scale">
      <Swatch
        name="50"
        hex="#FFF8EE"
        cssVar="--color-orange-50"
        textColor="#1E3D59"
      />
      <Swatch
        name="100"
        hex="#FEF0DB"
        cssVar="--color-orange-100"
        textColor="#1E3D59"
      />
      <Swatch
        name="200"
        hex="#FDE0B0"
        cssVar="--color-orange-200"
        textColor="#1E3D59"
      />
      <Swatch
        name="300"
        hex="#FBC275"
        cssVar="--color-orange-300"
        textColor="#1E3D59"
      />
      <Swatch
        name="400"
        hex="#FA9819"
        cssVar="--color-orange-400"
        textColor="#fff"
      />
    </Section>
    <div className="grid grid-cols-5 gap-3">
      <Swatch name="500" hex="#E88A0F" cssVar="--color-orange-500" />
      <Swatch name="600" hex="#CD4900" cssVar="--color-orange-600" />
      <Swatch name="700" hex="#A53D00" cssVar="--color-orange-700" />
      <Swatch name="800" hex="#7A2E00" cssVar="--color-orange-800" />
      <Swatch name="900" hex="#4A1C00" cssVar="--color-orange-900" />
    </div>

    {/* Navy/Brand Scale */}
    <Section title="Navy / Brand Scale">
      <Swatch
        name="50"
        hex="#F4F8FC"
        cssVar="--color-brand-50"
        textColor="#1E3D59"
      />
      <Swatch
        name="100"
        hex="#DEEEFE"
        cssVar="--color-brand-100"
        textColor="#1E3D59"
      />
      <Swatch
        name="200"
        hex="#C6EBF7"
        cssVar="--color-brand-200"
        textColor="#1E3D59"
      />
      <Swatch
        name="300"
        hex="#8BBFDE"
        cssVar="--color-brand-300"
        textColor="#1E3D59"
      />
      <Swatch name="400" hex="#5A9AC4" cssVar="--color-brand-400" />
    </Section>
    <div className="grid grid-cols-5 gap-3">
      <Swatch name="500" hex="#3A7AAD" cssVar="--color-brand-500" />
      <Swatch name="600" hex="#2B6090" cssVar="--color-brand-600" />
      <Swatch name="700" hex="#1E4A73" cssVar="--color-brand-700" />
      <Swatch name="800" hex="#1E3D59" cssVar="--color-brand-800" />
      <Swatch name="900" hex="#0C1420" cssVar="--color-brand-900" />
    </div>

    {/* Gray Scale */}
    <Section title="Gray Scale (Cool-tinted)">
      <Swatch
        name="50"
        hex="#F8F9FB"
        cssVar="--color-gray-50"
        textColor="#1E3D59"
      />
      <Swatch
        name="100"
        hex="#F0F2F5"
        cssVar="--color-gray-100"
        textColor="#1E3D59"
      />
      <Swatch
        name="200"
        hex="#E0E4E9"
        cssVar="--color-gray-200"
        textColor="#1E3D59"
      />
      <Swatch
        name="300"
        hex="#C5CBD4"
        cssVar="--color-gray-300"
        textColor="#1E3D59"
      />
      <Swatch
        name="400"
        hex="#8E99A8"
        cssVar="--color-gray-400"
        textColor="#fff"
      />
    </Section>
    <div className="grid grid-cols-5 gap-3">
      <Swatch name="500" hex="#5E6B7D" cssVar="--color-gray-500" />
      <Swatch name="600" hex="#41506A" cssVar="--color-gray-600" />
      <Swatch name="700" hex="#2E3F56" cssVar="--color-gray-700" />
      <Swatch name="800" hex="#1E3D59" cssVar="--color-gray-800" />
      <Swatch name="900" hex="#0C1420" cssVar="--color-gray-900" />
    </div>

    {/* Semantic Colors */}
    <Section title="Semantic Colors">
      <Swatch name="Success" hex="#16a34a" cssVar="--color-success-600" />
      <Swatch name="Warning" hex="#d97706" cssVar="--color-warning-600" />
      <Swatch name="Error" hex="#dc2626" cssVar="--color-error-600" />
      <Swatch name="Info" hex="#1E3D59" cssVar="--primary" />
      <Swatch name="Destructive" hex="#d4183d" cssVar="--destructive" />
    </Section>
  </div>
);
