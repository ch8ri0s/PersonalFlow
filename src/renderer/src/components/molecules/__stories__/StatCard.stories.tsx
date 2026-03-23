// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Users, Building2 } from 'lucide-react';
import StatCard from '../StatCard';

const meta: Meta<typeof StatCard> = {
  title: 'Molecules/StatCard',
  component: StatCard,
  parameters: {
    layout: 'centered',
  },
  args: {
    value: 1234,
    label: 'Total',
    icon: <Users className="h-6 w-6" />,
  },
};

export default meta;
type Story = StoryObj<typeof StatCard>;

export const Default: Story = {};

export const Contacts: Story = {
  args: {
    value: 256,
    label: 'Contacts',
    icon: <Users className="h-6 w-6" />,
  },
};

export const Companies: Story = {
  args: {
    value: 42,
    label: 'Companies',
    icon: <Building2 className="h-6 w-6" />,
  },
};

export const Clickable: Story = {
  args: {
    value: 99,
    label: 'Clickable',
    onClick: () => {
      alert('Stat clicked');
    },
  },
};
