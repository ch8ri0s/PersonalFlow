// SPDX-License-Identifier: EUPL-1.2
/**
 * Presence wiring of the shared primitives (Story 86.2).
 *
 * The shadcn `Dialog` / `AlertDialog` roots and `ConfirmationModal` count in
 * `modalCount`; the shadcn `DropdownMenu` root and `ui/Popover` count in
 * `layerCount`; tooltips count in neither. Each Radix wrapper keeps working
 * controlled (`open` prop) and uncontrolled (Radix owns the state, the wrapper
 * mirrors it), and still forwards `onOpenChange`.
 */

import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  selectLayerOpen,
  selectModalOpen,
  useUIStore,
} from '../../../../src/renderer/src/stores/uiStore';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '../../../../src/renderer/src/ui/shadcn/dialog';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '../../../../src/renderer/src/ui/shadcn/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../../../src/renderer/src/ui/shadcn/dropdown-menu';
import {
  Select,
  SelectTrigger,
  SelectValue,
} from '../../../../src/renderer/src/ui/shadcn/select';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../../../../src/renderer/src/ui/Popover';
import { ConfirmationModal } from '../../../../src/renderer/src/ui/ConfirmationModal';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../../../../src/renderer/src/ui/Tooltip';

const counts = () => {
  const { modalCount, layerCount } = useUIStore.getState();
  return { modalCount, layerCount };
};

const pressEscape = () => {
  act(() => {
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'Escape',
    });
  });
};

type OpenProps = {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
};

const TestDialog = ({
  label = 'dialog',
  children,
  ...props
}: OpenProps & { label?: string; children?: React.ReactNode }) => (
  <Dialog {...props}>
    <DialogTrigger>{`open ${label}`}</DialogTrigger>
    <DialogContent>
      <DialogTitle>{`${label} title`}</DialogTitle>
      <DialogDescription>{`${label} description`}</DialogDescription>
      {children}
    </DialogContent>
  </Dialog>
);

const TestAlertDialog = (props: OpenProps) => (
  <AlertDialog {...props}>
    <AlertDialogTrigger>open alert</AlertDialogTrigger>
    <AlertDialogContent>
      <AlertDialogTitle>alert title</AlertDialogTitle>
      <AlertDialogDescription>alert description</AlertDialogDescription>
      <AlertDialogCancel>cancel alert</AlertDialogCancel>
    </AlertDialogContent>
  </AlertDialog>
);

const TestMenu = ({
  label = 'menu',
  ...props
}: OpenProps & { label?: string }) => (
  <DropdownMenu {...props}>
    <DropdownMenuTrigger>{`open ${label}`}</DropdownMenuTrigger>
    <DropdownMenuContent>
      <DropdownMenuItem>{`${label} item`}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);

const TestPopover = (props: OpenProps) => (
  <Popover {...props}>
    <PopoverTrigger>open popover</PopoverTrigger>
    <PopoverContent>popover body</PopoverContent>
  </Popover>
);

describe('presence roots', () => {
  beforeEach(() => {
    useUIStore.setState({
      commandPaletteOpen: false,
      modalCount: 0,
      layerCount: 0,
    });
  });

  it('keeps the Radix display names', () => {
    expect(Dialog.displayName).toBe('Dialog');
    expect(AlertDialog.displayName).toBe('AlertDialog');
    expect(DropdownMenu.displayName).toBe('DropdownMenu');
  });

  // ---------------------------------------------------------------------------
  // shadcn Dialog
  // ---------------------------------------------------------------------------
  describe('Dialog', () => {
    it('controlled: follows the open prop', () => {
      const { rerender } = render(<TestDialog open={false} />);
      expect(counts().modalCount).toBe(0);

      rerender(<TestDialog open />);
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(counts().modalCount).toBe(1);
      expect(selectModalOpen(useUIStore.getState())).toBe(true);

      rerender(<TestDialog open={false} />);
      expect(counts().modalCount).toBe(0);
    });

    it('controlled: forwards onOpenChange and stays as the parent decides', () => {
      const onOpenChange = vi.fn();
      render(<TestDialog open onOpenChange={onOpenChange} />);

      pressEscape();

      expect(onOpenChange).toHaveBeenCalledWith(false);
      // The parent did not close it, so it is still open and still counted
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(counts().modalCount).toBe(1);
    });

    it('uncontrolled: counts while opened by its trigger and releases on close', () => {
      const onOpenChange = vi.fn();
      render(<TestDialog onOpenChange={onOpenChange} />);
      expect(counts().modalCount).toBe(0);

      fireEvent.click(screen.getByText('open dialog'));
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(counts().modalCount).toBe(1);
      expect(onOpenChange).toHaveBeenLastCalledWith(true);

      fireEvent.click(screen.getByTestId('dialog-close-button'));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(counts().modalCount).toBe(0);
      expect(onOpenChange).toHaveBeenLastCalledWith(false);
    });

    it('uncontrolled: mirrors defaultOpen', () => {
      render(<TestDialog defaultOpen />);

      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(counts().modalCount).toBe(1);
    });

    it('nested dialogs count 1 → 2 → 0', () => {
      const Nested = ({ outer, inner }: { outer: boolean; inner: boolean }) => (
        <TestDialog label="outer" open={outer}>
          <TestDialog label="inner" open={inner} />
        </TestDialog>
      );
      const { rerender } = render(<Nested outer inner={false} />);
      expect(counts().modalCount).toBe(1);

      rerender(<Nested outer inner />);
      expect(counts().modalCount).toBe(2);

      rerender(<Nested outer={false} inner={false} />);
      expect(counts().modalCount).toBe(0);
      expect(selectModalOpen(useUIStore.getState())).toBe(false);
    });

    it('releases when unmounted while open', () => {
      const { unmount } = render(<TestDialog open />);
      expect(counts().modalCount).toBe(1);

      unmount();
      expect(counts().modalCount).toBe(0);
    });
  });

  // ---------------------------------------------------------------------------
  // shadcn AlertDialog
  // ---------------------------------------------------------------------------
  describe('AlertDialog', () => {
    it('controlled: follows the open prop', () => {
      const { rerender } = render(<TestAlertDialog open />);
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
      expect(counts().modalCount).toBe(1);

      rerender(<TestAlertDialog open={false} />);
      expect(counts().modalCount).toBe(0);
    });

    it('uncontrolled: counts while open and forwards onOpenChange', () => {
      const onOpenChange = vi.fn();
      render(<TestAlertDialog onOpenChange={onOpenChange} />);

      fireEvent.click(screen.getByText('open alert'));
      expect(counts().modalCount).toBe(1);
      expect(onOpenChange).toHaveBeenLastCalledWith(true);

      fireEvent.click(screen.getByText('cancel alert'));
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(counts().modalCount).toBe(0);
      expect(onOpenChange).toHaveBeenLastCalledWith(false);
    });

    it('uncontrolled: mirrors defaultOpen', () => {
      render(<TestAlertDialog defaultOpen />);

      expect(counts().modalCount).toBe(1);
    });
  });

  // ---------------------------------------------------------------------------
  // shadcn DropdownMenu — a layer, never a modal
  // ---------------------------------------------------------------------------
  describe('DropdownMenu', () => {
    it('uncontrolled: layerCount 1 while opened by its trigger, 0 after close', () => {
      const onOpenChange = vi.fn();
      render(<TestMenu onOpenChange={onOpenChange} />);
      expect(counts().layerCount).toBe(0);

      fireEvent.keyDown(screen.getByText('open menu'), { key: 'Enter' });
      expect(screen.getByRole('menu')).toBeInTheDocument();
      expect(counts()).toEqual({ modalCount: 0, layerCount: 1 });
      expect(selectLayerOpen(useUIStore.getState())).toBe(true);
      expect(selectModalOpen(useUIStore.getState())).toBe(false);
      expect(onOpenChange).toHaveBeenLastCalledWith(true);

      pressEscape();
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(counts().layerCount).toBe(0);
      expect(onOpenChange).toHaveBeenLastCalledWith(false);
    });

    it('uncontrolled: releases when an item is selected', () => {
      render(<TestMenu />);

      fireEvent.keyDown(screen.getByText('open menu'), { key: 'Enter' });
      expect(counts().layerCount).toBe(1);

      fireEvent.click(screen.getByText('menu item'));
      expect(counts().layerCount).toBe(0);
    });

    it('controlled: follows the open prop', () => {
      const { rerender } = render(<TestMenu open />);
      expect(counts().layerCount).toBe(1);

      rerender(<TestMenu open={false} />);
      expect(counts().layerCount).toBe(0);
    });

    it('uncontrolled: mirrors defaultOpen and releases on unmount', () => {
      const { unmount } = render(<TestMenu defaultOpen />);
      expect(counts().layerCount).toBe(1);

      unmount();
      expect(counts().layerCount).toBe(0);
    });
  });

  // ---------------------------------------------------------------------------
  // shadcn Select — its listbox is a popper layer, never a modal
  // ---------------------------------------------------------------------------
  describe('Select', () => {
    const TestSelect = (props: {
      open?: boolean;
      defaultOpen?: boolean;
      onOpenChange?: (open: boolean) => void;
    }) => (
      <Select {...props}>
        <SelectTrigger aria-label="pick one">
          <SelectValue placeholder="pick one" />
        </SelectTrigger>
      </Select>
    );

    it('controlled: follows the open prop and never counts as a modal', () => {
      const { rerender } = render(<TestSelect open />);
      expect(counts()).toEqual({ modalCount: 0, layerCount: 1 });
      expect(selectModalOpen(useUIStore.getState())).toBe(false);

      rerender(<TestSelect open={false} />);
      expect(counts().layerCount).toBe(0);
    });

    it('uncontrolled: mirrors defaultOpen and releases on unmount', () => {
      const { unmount } = render(<TestSelect defaultOpen />);
      expect(counts().layerCount).toBe(1);

      unmount();
      expect(counts().layerCount).toBe(0);
    });
  });

  // ---------------------------------------------------------------------------
  // ui/Popover — a layer, never a modal
  // ---------------------------------------------------------------------------
  describe('Popover', () => {
    it('uncontrolled: counts while opened by its trigger, releases on Escape', () => {
      render(<TestPopover />);
      expect(counts().layerCount).toBe(0);

      fireEvent.click(screen.getByText('open popover'));
      expect(screen.getByText('popover body')).toBeInTheDocument();
      expect(counts()).toEqual({ modalCount: 0, layerCount: 1 });

      pressEscape();
      expect(screen.queryByText('popover body')).not.toBeInTheDocument();
      expect(counts().layerCount).toBe(0);
    });

    it('controlled: follows the resolved open prop', () => {
      const onOpenChange = vi.fn();
      const { rerender } = render(
        <TestPopover open onOpenChange={onOpenChange} />
      );
      expect(counts().layerCount).toBe(1);

      rerender(<TestPopover open={false} onOpenChange={onOpenChange} />);
      expect(counts().layerCount).toBe(0);
    });
  });

  it('a popover and a menu open together: layerCount 2 → 0, never a modal', () => {
    const Layers = ({ open }: { open: boolean }) => (
      <>
        <TestPopover open={open} onOpenChange={() => undefined} />
        <TestMenu open={open} />
      </>
    );
    const { rerender } = render(<Layers open />);
    expect(counts()).toEqual({ modalCount: 0, layerCount: 2 });
    expect(selectModalOpen(useUIStore.getState())).toBe(false);

    rerender(<Layers open={false} />);
    expect(counts()).toEqual({ modalCount: 0, layerCount: 0 });
    expect(selectModalOpen(useUIStore.getState())).toBe(false);
  });

  // ---------------------------------------------------------------------------
  // ui/ConfirmationModal
  // ---------------------------------------------------------------------------
  describe('ConfirmationModal', () => {
    const renderModal = (isOpen: boolean) => (
      <ConfirmationModal
        isOpen={isOpen}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        title="Delete?"
        message="This cannot be undone."
      />
    );

    it('counts while isOpen and releases when closed', () => {
      const { rerender } = render(renderModal(false));
      expect(counts().modalCount).toBe(0);

      rerender(renderModal(true));
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(counts().modalCount).toBe(1);

      rerender(renderModal(false));
      expect(counts().modalCount).toBe(0);
    });

    it('releases when unmounted while open', () => {
      const { unmount } = render(renderModal(true));
      expect(counts().modalCount).toBe(1);

      unmount();
      expect(counts().modalCount).toBe(0);
    });
  });

  // ---------------------------------------------------------------------------
  // Tooltips count in neither
  // ---------------------------------------------------------------------------
  it('an open tooltip is not a layer', () => {
    render(
      <TooltipProvider>
        <Tooltip open>
          <TooltipTrigger>hover me</TooltipTrigger>
          <TooltipContent>tip</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );

    expect(screen.getAllByText('tip').length).toBeGreaterThan(0);
    expect(counts()).toEqual({ modalCount: 0, layerCount: 0 });
    expect(selectLayerOpen(useUIStore.getState())).toBe(false);
  });
});
