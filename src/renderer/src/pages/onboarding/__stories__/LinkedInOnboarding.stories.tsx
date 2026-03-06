// SPDX-License-Identifier: EUPL-1.2
import type { Meta, StoryObj } from '@storybook/react-vite';
import { LinkedInOnboarding } from '../LinkedInOnboarding';

const meta: Meta<typeof LinkedInOnboarding> = {
  title: 'Pages/Onboarding/LinkedInOnboarding',
  component: LinkedInOnboarding,
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;
type Story = StoryObj<typeof LinkedInOnboarding>;

/** Default renders the install step (step 1 of the wizard) */
export const InstallStep: Story = {};
