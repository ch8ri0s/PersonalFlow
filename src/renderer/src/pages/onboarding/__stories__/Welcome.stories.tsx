// SPDX-License-Identifier: EUPL-1.2
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Welcome } from '../../Welcome';

const meta: Meta<typeof Welcome> = {
  title: 'Pages/Onboarding/Welcome',
  component: Welcome,
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;
type Story = StoryObj<typeof Welcome>;

export const Default: Story = {};
