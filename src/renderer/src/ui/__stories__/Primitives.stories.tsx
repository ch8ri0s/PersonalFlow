// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Separator,
  Progress,
  FormItem,
  FormLabel,
  FormMessage,
  FormControl,
  Input,
  ConfirmationModal,
} from '../index';

const meta: Meta = {
  title: 'UI/Atoms/Primitives',
  parameters: {
    layout: 'centered',
  },
} as Meta;

export default meta;
type Story = StoryObj;

export const SeparatorDemo: Story = {
  render: () => (
    <div className="w-96">
      <div>Section A</div>
      <Separator className="my-3" />
      <div>Section B</div>
    </div>
  ),
  name: 'Separator',
};

export const ProgressDemo: Story = {
  render: () => <Progress value={45} className="w-64" />,
  name: 'Progress',
};

export const FormDemo: Story = {
  render: () => (
    <div className="space-y-2">
      <FormItem>
        <FormLabel>Email</FormLabel>
        <FormControl>
          <Input placeholder="you@example.com" />
        </FormControl>
        <FormMessage />
      </FormItem>
    </div>
  ),
  name: 'Form',
};

export const ConfirmationModalDemo: Story = {
  render: () => (
    <ConfirmationModal
      isOpen
      title="Confirm Action"
      message="Are you sure you want to proceed?"
      confirmText="Confirm"
      onClose={() => {}}
      onConfirm={() => {}}
    />
  ),
  name: 'ConfirmationModal',
};
