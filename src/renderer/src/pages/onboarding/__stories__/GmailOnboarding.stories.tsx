// SPDX-License-Identifier: EUPL-1.2
import type { Meta, StoryObj } from '@storybook/react-vite';
import { GmailOnboarding } from '../GmailOnboarding';

const meta: Meta<typeof GmailOnboarding> = {
  title: 'Pages/Onboarding/GmailOnboarding',
  component: GmailOnboarding,
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;
type Story = StoryObj<typeof GmailOnboarding>;

/** Default renders the explanation step (step 1 of the wizard) */
export const ExplanationStep: Story = {};
