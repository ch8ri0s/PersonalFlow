// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Route, Routes } from 'react-router-dom';
import { Welcome } from '../../Welcome';
import { OnboardingFrame } from '../frame/OnboardingFrame';

/** Step 1 inside the onboarding frame (Story 93.1); the preview supplies the router. */
const meta: Meta<typeof Welcome> = {
  title: 'Pages/Onboarding/Welcome',
  component: Welcome,
  parameters: {
    layout: 'fullscreen',
  },
  decorators: [
    (Story) => (
      <Routes>
        <Route element={<OnboardingFrame />}>
          <Route path="*" element={<Story />} />
        </Route>
      </Routes>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof Welcome>;

export const Default: Story = {};
