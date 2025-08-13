import type { Meta, StoryObj } from '@storybook/react-vite';
import { Input } from '../Input';
import { Select, SelectItem } from '../Select';
import { Switch } from '../Switch';
import { Badge } from '../Badge';

const meta: Meta = {
  title: 'UI/Atoms/FormPrimitives',
  parameters: {
    layout: 'padded',
  },
};

export default meta;

type Story = StoryObj;

export const Inputs: Story = {
  render: () => (
    <div className="grid gap-4">
      <Input placeholder="Type here" />
      <Input placeholder="Disabled" disabled />
    </div>
  ),
};

export const Selects: Story = {
  render: () => (
    <div className="grid gap-4">
      <Select value="one" onValueChange={() => {}}>
        <SelectItem value="one">Option One</SelectItem>
        <SelectItem value="two">Option Two</SelectItem>
      </Select>
    </div>
  ),
};

export const Switches: Story = {
  render: () => (
    <div className="flex items-center gap-4">
      <Switch defaultChecked />
      <Switch />
    </div>
  ),
};

export const Badges: Story = {
  render: () => (
    <div className="flex items-center gap-2">
      <Badge>Default</Badge>
      <Badge className="bg-[var(--color-brand-100)] text-[var(--color-brand-700)]">
        Brand
      </Badge>
    </div>
  ),
};
