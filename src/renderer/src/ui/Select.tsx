import * as React from 'react';
import * as RadixSelect from '@radix-ui/react-select';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/utils';

const triggerVariants = cva(
  [
    'inline-flex items-center justify-between gap-2',
    'w-full rounded-[var(--radius-md)]',
    'bg-[var(--surface-default)] text-[var(--color-gray-900)]',
    'border border-[var(--border-default)]',
    'px-3 text-sm',
    'focus-visible:outline-none u-focus-ring',
    'disabled:opacity-[var(--opacity-disabled)] disabled:cursor-not-allowed',
    'transition-colors duration-[var(--transition-base)] ease-[var(--easing-standard)]',
  ].join(' '),
  {
    variants: {
      size: {
        sm: 'h-8',
        md: 'h-10',
        lg: 'h-11',
      },
    },
    defaultVariants: { size: 'md' },
  }
);

export interface SelectProps extends VariantProps<typeof triggerVariants> {
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  children: React.ReactNode;
  className?: string;
}

export const Select = ({ value, onValueChange, placeholder, size, children, className }: SelectProps) => {
  return (
    <RadixSelect.Root value={value} onValueChange={onValueChange}>
      <RadixSelect.Trigger className={cn(triggerVariants({ size }), className)}>
        <RadixSelect.Value placeholder={placeholder} />
        <RadixSelect.Icon className="text-[var(--color-gray-500)]">▾</RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal>
        <RadixSelect.Content
          className={cn(
            'z-50 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[var(--radius-md)]',
            'bg-[var(--surface-default)] text-[var(--color-gray-900)] shadow-lg border border-[var(--border-default)]'
          )}
          position="popper"
        >
          <RadixSelect.Viewport className="p-1">
            {children}
          </RadixSelect.Viewport>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
};

export const SelectItem = React.forwardRef<HTMLDivElement, { value: string; children: React.ReactNode }>(
  ({ value, children, ...props }, ref) => (
    <RadixSelect.Item
      ref={ref}
      value={value}
      className={cn(
        'relative flex cursor-pointer select-none items-center rounded-[var(--radius-sm)] px-2 py-1.5 text-sm',
        'text-[var(--color-gray-900)] outline-none u-focus-ring hover:bg-[var(--color-brand-50)] dark:hover:bg-[var(--color-brand-900)]'
      )}
      {...props}
    >
      <RadixSelect.ItemText>{children}</RadixSelect.ItemText>
    </RadixSelect.Item>
  )
);
SelectItem.displayName = 'SelectItem';


