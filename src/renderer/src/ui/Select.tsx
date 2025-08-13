import * as React from 'react';
import * as RadixSelect from '@radix-ui/react-select';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/utils';

const triggerVariants = cva(
  [
    'inline-flex items-center justify-between gap-2',
    'w-full rounded-[var(--radius-md)]',
    'bg-[color-mix(in_oklab,_var(--color-gray-100)_60%,_#fff)] dark:bg-[color-mix(in_oklab,_var(--color-gray-800)_50%,_#000)]',
    'text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]',
    'px-3 text-sm',
    'border-0 shadow-inner focus-visible:outline-none u-focus-ring',
    'disabled:opacity-[var(--opacity-disabled)] disabled:cursor-not-allowed',
    'transition-[background,box-shadow,color] duration-[var(--transition-base)] ease-[var(--easing-standard)]',
  ].join(' '),
  {
    variants: {
      size: {
        sm: 'h-8',
        md: 'h-10',
        lg: 'h-11',
      },
      tone: {
        default: '',
        subtle: 'bg-[color-mix(in_oklab,_var(--color-gray-100)_40%,_#fff)]',
      },
    },
    defaultVariants: { size: 'md', tone: 'default' },
  }
);

export interface SelectProps extends VariantProps<typeof triggerVariants> {
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  children: React.ReactNode;
  className?: string;
}

export const Select = ({
  value,
  onValueChange,
  placeholder,
  size,
  tone,
  children,
  className,
}: SelectProps) => {
  return (
    <RadixSelect.Root value={value} onValueChange={onValueChange}>
      <RadixSelect.Trigger
        className={cn(triggerVariants({ size, tone }), className)}
      >
        <RadixSelect.Value placeholder={placeholder} />
        <RadixSelect.Icon className="text-[var(--color-gray-500)]">
          ▾
        </RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal>
        <RadixSelect.Content
          className={cn(
            'z-50 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[var(--radius-md)]',
            'bg-[var(--surface-default)] text-[var(--color-gray-900)] border border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] shadow-lg'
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

export const SelectItem = React.forwardRef<
  HTMLDivElement,
  { value: string; children: React.ReactNode }
>(({ value, children, ...props }, ref) => (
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
));
SelectItem.displayName = 'SelectItem';
