// SPDX-License-Identifier: EUPL-1.2
import type { Meta, StoryObj } from '@storybook/react-vite';
import { PageHeader } from '../PageHeader';
import { Button } from '../../../ui';
import { Download, Plus } from 'lucide-react';

const meta: Meta<typeof PageHeader> = {
  title: 'Components/Molecules/PageHeader',
  component: PageHeader,
  args: {
    title: 'Contacts',
    description: 'Manage your network with quick actions and filters',
  },
  parameters: {
    layout: 'padded',
  },
};

export default meta;

type Story = StoryObj<typeof PageHeader>;

export const Default: Story = {
  args: {
    actions: (
      <div className="flex items-center gap-3">
        <Button variant="ghost" className="h-9 px-3">
          <Download className="h-4 w-4 mr-1.5" /> Import / Export
        </Button>
        <Button className="h-9 px-3">
          <Plus className="h-4 w-4 mr-1.5" /> Add Contact
        </Button>
      </div>
    ),
  },
};
