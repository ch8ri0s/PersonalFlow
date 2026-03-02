// SPDX-License-Identifier: EUPL-1.2
import type { Meta, StoryObj } from '@storybook/react-vite';
import { TableCard } from '../TableCard';
import { Button } from '../../../ui';
import { Download, Plus } from 'lucide-react';

const meta: Meta<typeof TableCard> = {
  title: 'Components/Organisms/TableCard',
  component: TableCard,
  args: {
    title: 'Example Table',
    description: 'Borderless container with subtle elevation wrapping a table',
    elevation: 'sm',
  },
  parameters: {
    layout: 'padded',
  },
};

export default meta;

type Story = StoryObj<typeof TableCard>;

export const Default: Story = {
  render: (args) => (
    <TableCard
      {...args}
      actions={
        <div className="flex items-center gap-[var(--spacing-3)]">
          <Button variant="ghost" className="h-9 px-3">
            <Download className="h-4 w-4 mr-1.5" /> Export
          </Button>
          <Button className="h-9 px-3">
            <Plus className="h-4 w-4 mr-1.5" /> Add Row
          </Button>
        </div>
      }
      headerChildren={
        <div className="flex items-center gap-3">
          <input
            className="h-9 rounded-[var(--radius-md)] px-3 text-sm bg-[var(--surface-subtle)] dark:bg-[var(--surface-subtle-dark)] outline-none focus-visible:u-focus-ring"
            placeholder="Search..."
          />
        </div>
      }
    >
      {/* Placeholder content mimicking a table header + rows without borders */}
      <div className="grid gap-2">
        <div className="grid grid-cols-3 text-xs text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)]">
          <div>Name</div>
          <div>Email</div>
          <div>Company</div>
        </div>
        {[1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className="grid grid-cols-3 text-sm py-2 rounded-[var(--radius-sm)] u-hover-tint"
          >
            <div>Person {i}</div>
            <div>person{i}@example.com</div>
            <div>Acme Inc</div>
          </div>
        ))}
      </div>
    </TableCard>
  ),
};
