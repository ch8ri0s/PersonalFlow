// SPDX-License-Identifier: EUPL-1.2
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../index';
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from '../index';
import { Popover, PopoverTrigger, PopoverContent } from '../index';
import {
  Tooltip,
  TooltipProvider,
  TooltipTrigger,
  TooltipContent,
} from '../index';

const meta: Meta = {
  title: 'UI/Atoms/Overlays',
};

export default meta;

type Story = StoryObj;

export const DialogExample: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="default">Open dialog</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Confirm action</DialogTitle>
          <DialogDescription>This action cannot be undone.</DialogDescription>
        </DialogHeader>
        <div className="text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-300)]">
          Are you sure you want to proceed?
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button>Confirm</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};

export const PopoverExample: Story = {
  render: () => (
    <Popover>
      <PopoverTrigger>
        <Button variant="secondary">Open popover</Button>
      </PopoverTrigger>
      <PopoverContent className="w-56">
        <div className="text-sm">
          This is a popover with borderless panel and shadow.
        </div>
      </PopoverContent>
    </Popover>
  ),
};

export const TooltipExample: Story = {
  render: () => (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost">Hover me</Button>
        </TooltipTrigger>
        <TooltipContent>
          <div className="text-xs">Helpful info</div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  ),
};
