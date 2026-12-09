// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Route, Routes } from 'react-router-dom';
import { OnboardingComplete } from '../OnboardingComplete';
import { OnboardingFrame } from '../frame/OnboardingFrame';

/**
 * Step 3 inside the onboarding frame (Story 93.1). The summary tiles are
 * Story 93.9's; the preview supplies the router.
 */
const meta: Meta<typeof OnboardingComplete> = {
  title: 'Pages/Onboarding/OnboardingComplete',
  component: OnboardingComplete,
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
type Story = StoryObj<typeof OnboardingComplete>;

export const Default: Story = {};
