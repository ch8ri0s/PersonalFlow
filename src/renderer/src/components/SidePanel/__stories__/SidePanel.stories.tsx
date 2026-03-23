// SPDX-License-Identifier: EUPL-1.2
import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { SidePanel } from '../SidePanel';

const meta: Meta<typeof SidePanel> = {
  title: 'Panels/SidePanel',
  component: SidePanel,
  parameters: {
    layout: 'fullscreen',
  },
  args: {
    title: 'Panel title',
    defaultWidth: 420,
    minWidth: 300,
    maxWidth: 800,
  },
};

export default meta;
type Story = StoryObj<typeof SidePanel>;

export const Open: Story = {
  render: (args) => (
    <div style={{ height: '80vh' }}>
      <SidePanel {...args} open onClose={() => {}}>
        <div style={{ padding: 16 }}>
          <p>
            This is a simple panel content area. Drag the right edge to resize.
          </p>
          <p style={{ marginTop: 8 }}>
            Use this component to host intelligence or detail views.
          </p>
        </div>
      </SidePanel>
    </div>
  ),
};

// Separate component to use hooks properly
const ToggleableStory = (args: React.ComponentProps<typeof SidePanel>) => {
  const [open, setOpen] = useState(true);
  return (
    <div style={{ height: '80vh', padding: 16 }}>
      <button onClick={() => setOpen((v) => !v)} style={{ marginBottom: 12 }}>
        {open ? 'Close' : 'Open'} panel
      </button>
      <SidePanel
        {...args}
        open={open}
        onClose={() => setOpen(false)}
        title="Toggleable panel"
      >
        <div style={{ padding: 16 }}>Some content...</div>
      </SidePanel>
    </div>
  );
};

export const Toggleable: Story = {
  render: (args) => <ToggleableStory {...args} />,
};
