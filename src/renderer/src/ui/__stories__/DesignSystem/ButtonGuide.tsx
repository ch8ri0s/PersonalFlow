// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  PrimaryCtaSection,
  SecondarySection,
  GhostSection,
  OutlineSection,
  DestructiveSection,
  LinkSection,
} from './ButtonGuide/VariantSections';
import {
  SizesSection,
  IconButtonsSection,
  LoadingStateSection,
  ButtonGroupsSection,
} from './ButtonGuide/UtilitySections';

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

    <PrimaryCtaSection />
    <SecondarySection />
    <GhostSection />
    <OutlineSection />
    <DestructiveSection />
    <LinkSection />
    <SizesSection />
    <IconButtonsSection />
    <LoadingStateSection />
    <ButtonGroupsSection />
  </div>
);
