// SPDX-License-Identifier: EUPL-1.2
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from '../Card';

const meta: Meta<typeof Card> = {
  title: 'UI/Atoms/Card',
  component: Card,
  args: {
    padding: 'md',
    elevation: 'sm',
  },
  parameters: {
    layout: 'padded',
  },
};

export default meta;

type Story = StoryObj<typeof Card>;

export const Default: Story = {
  render: (args) => (
    <Card {...args}>
      <CardHeader>
        <CardTitle>Card title</CardTitle>
        <CardDescription>Subtle description</CardDescription>
      </CardHeader>
      <CardContent>
        Content goes here. No borders; subtle elevation.
      </CardContent>
      <CardFooter>Footer area</CardFooter>
    </Card>
  ),
};

export const Elevations: Story = {
  render: () => (
    <div className="grid grid-cols-1 gap-4">
      <Card elevation="none">
        <CardContent>No elevation</CardContent>
      </Card>
      <Card elevation="sm">
        <CardContent>Small elevation</CardContent>
      </Card>
      <Card elevation="md">
        <CardContent>Medium elevation</CardContent>
      </Card>
    </div>
  ),
};
