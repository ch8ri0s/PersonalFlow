// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { InputSection } from './FormFieldGuide/InputSection';
import { TextareaSection } from './FormFieldGuide/TextareaSection';
import { SelectSection } from './FormFieldGuide/SelectSection';
import { ToggleControls } from './FormFieldGuide/ToggleControls';
import { SearchInputSection } from './FormFieldGuide/SearchInputSection';
import { FormLayoutSection } from './FormFieldGuide/FormLayoutSection';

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
