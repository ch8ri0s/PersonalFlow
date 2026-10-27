// SPDX-License-Identifier: EUPL-1.2
import type { Meta, StoryObj } from '@storybook/react-vite';
import Sidebar from '..';

const meta: Meta<typeof Sidebar> = {
  title: 'Navigation/Sidebar',
  component: Sidebar,
  parameters: {
    layout: 'fullscreen',
  },
  args: {
    activeNavRoute: '/dashboard',
    onCollapse: () => {},
    contextVariant: 'default',
  },
};

export default meta;
type Story = StoryObj<typeof Sidebar>;

export const Expanded: Story = {
  args: {
    collapsed: false,
    navRailState: 'pinned',
  },
};

export const Collapsed: Story = {
  args: {
    collapsed: true,
    navRailState: 'rail',
  },
};

export const ContactsContext: Story = {
  args: {
    collapsed: false,
    navRailState: 'pinned',
    contextVariant: 'contacts',
    activeNavRoute: '/contacts',
  },
};
