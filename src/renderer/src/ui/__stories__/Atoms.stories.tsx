import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Checkbox } from '../Checkbox';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../Tabs';
import {
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '../Tooltip';
import { Progress } from '../Progress';
import { Popover, PopoverTrigger, PopoverContent } from '../Popover';

const meta: Meta = {
  title: 'UI/Atoms',
  parameters: {
    layout: 'centered',
  },
} as Meta;

export default meta;
type Story = StoryObj;

export const CheckboxDefault: Story = {
  render: () => <Checkbox aria-label="Demo checkbox" defaultChecked />,
  name: 'Checkbox',
};

export const TabsDefault: Story = {
  render: () => (
    <Tabs defaultValue="one" className="w-80">
      <TabsList>
        <TabsTrigger value="one">One</TabsTrigger>
        <TabsTrigger value="two">Two</TabsTrigger>
        <TabsTrigger value="three">Three</TabsTrigger>
      </TabsList>
      <TabsContent value="one">Tab One content</TabsContent>
      <TabsContent value="two">Tab Two content</TabsContent>
      <TabsContent value="three">Tab Three content</TabsContent>
    </Tabs>
  ),
  name: 'Tabs',
};

export const TooltipDefault: Story = {
  render: () => (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger className="px-3 py-2 rounded-md bg-[var(--surface-default)]">
          Hover me
        </TooltipTrigger>
        <TooltipContent>Helpful hint</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  ),
  name: 'Tooltip',
};

export const ProgressDefault: Story = {
  render: () => <Progress value={64} className="w-64" />,
  name: 'Progress',
};

export const PopoverDefault: Story = {
  render: () => (
    <Popover>
      <PopoverTrigger className="px-3 py-2 rounded-md bg-[var(--surface-default)]">
        Open popover
      </PopoverTrigger>
      <PopoverContent align="center" className="w-56">
        Popover content
      </PopoverContent>
    </Popover>
  ),
  name: 'Popover',
};
