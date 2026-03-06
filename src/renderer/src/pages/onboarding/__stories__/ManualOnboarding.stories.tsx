// SPDX-License-Identifier: EUPL-1.2
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ManualOnboarding } from '../ManualOnboarding';

const meta: Meta<typeof ManualOnboarding> = {
  title: 'Pages/Onboarding/ManualOnboarding',
  component: ManualOnboarding,
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;
type Story = StoryObj<typeof ManualOnboarding>;

/** Default renders the contact creation form */
export const FormStep: Story = {};
