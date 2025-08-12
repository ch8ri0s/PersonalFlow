import * as React from 'react';
import * as RadixSwitch from '@radix-ui/react-switch';
import { cn } from '../lib/utils';

export interface SwitchProps extends React.ComponentPropsWithoutRef<typeof RadixSwitch.Root> {
  size?: 'sm' | 'md';
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void | Promise<void>;
}

export const Switch = React.forwardRef<
  React.ElementRef<typeof RadixSwitch.Root>,
  SwitchProps
>(({ className, size = 'md', ...props }, ref) => {
  const dim = size === 'sm' ? 'w-9 h-5' : 'w-11 h-6';
  const thumb = size === 'sm' ? 'w-4 h-4 translate-x-0.5 data-[state=checked]:translate-x-4' : 'w-5 h-5 translate-x-0.5 data-[state=checked]:translate-x-5';
  return (
    <RadixSwitch.Root
      ref={ref}
      className={cn(
        'peer inline-flex shrink-0 cursor-pointer items-center rounded-full border border-[var(--border-default)]',
        'transition-colors duration-[var(--transition-base)] ease-[var(--easing-standard)]',
        'data-[state=unchecked]:bg-[var(--surface-subtle)] data-[state=checked]:bg-[var(--color-brand-600)]',
        'focus-visible:outline-none u-focus-ring',
        'disabled:opacity-[var(--opacity-disabled)] disabled:cursor-not-allowed',
        dim,
        className
      )}
      {...props}
    >
      <RadixSwitch.Thumb
        className={cn(
          'pointer-events-none block rounded-full bg-white shadow transition-transform',
          thumb
        )}
      />
    </RadixSwitch.Root>
  );
});
Switch.displayName = 'Switch';


