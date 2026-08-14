// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CardsSection } from './ComponentGallery/CardsSection';
import { BadgesSection } from './ComponentGallery/BadgesSection';
import { DialogSection } from './ComponentGallery/DialogSection';
import { InteractiveSection } from './ComponentGallery/InteractiveSection';
import { ToastsSection } from './ComponentGallery/ToastsSection';
import { ConfidenceSection } from './ComponentGallery/ConfidenceSection';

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
