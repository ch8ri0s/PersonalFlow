// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { VirtualizedDataTable } from '../VirtualizedDataTable';
import type { DataTableColumnDef } from '../VirtualizedDataTable';

type Person = {
  id: string;
  name: string;
  email: string;
};

const meta: Meta<typeof VirtualizedDataTable<Person>> = {
  title: 'Tables/VirtualizedDataTable',
  component: VirtualizedDataTable as any,
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;
type Story = StoryObj<typeof VirtualizedDataTable<Person>>;

const columns: DataTableColumnDef<Person>[] = [
  {
    id: 'name',
    header: 'Name',
    accessorKey: 'name',
  },
  {
    id: 'email',
    header: 'Email',
    accessorKey: 'email',
  },
];

const data: Person[] = Array.from({ length: 100 }, (_, i) => ({
  id: `p${i + 1}`,
  name: `Person ${i + 1}`,
  email: `person${i + 1}@example.com`,
}));

export const Default: Story = {
  render: () => (
    <div style={{ padding: 16 }}>
      <VirtualizedDataTable<Person>
        columns={columns}
        data={data}
        searchColumn="name"
        searchPlaceholder="Search people..."
        virtualized
        estimatedRowHeight={48}
        overscan={5}
        pageSize={20}
        showFooterStats
        columnCalculations={{}}
      />
    </div>
  ),
};

export const Empty: Story = {
  render: () => (
    <div style={{ padding: 16 }}>
      <VirtualizedDataTable<Person>
        columns={columns}
        data={[]}
        searchColumn="name"
        emptyMessage="No items to display"
      />
    </div>
  ),
};
