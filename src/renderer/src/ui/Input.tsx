import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/utils';

const inputVariants = cva(
  [
    'w-full rounded-[var(--radius-md)]',
    'bg-[var(--surface-default)] text-[var(--color-gray-900)]',
    'placeholder:text-[var(--color-gray-400)]',
    'border border-[var(--border-default)]',
    'focus-visible:outline-none u-focus-ring',
    'disabled:opacity-[var(--opacity-disabled)] disabled:cursor-not-allowed',
    'transition-colors duration-[var(--transition-base)] ease-[var(--easing-standard)]',
  ].join(' '),
  {
    variants: {
      size: {
        sm: 'h-8 px-2 text-sm',
        md: 'h-10 px-3 text-sm',
        lg: 'h-11 px-3 text-base',
      },
      invalid: {
        true: 'border-[var(--color-error-400)] focus-visible:ring-[var(--color-error-300)]',
        false: '',
      },
    },
    defaultVariants: {
      size: 'md',
      invalid: false,
    },
  }
);

export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'>,
    VariantProps<typeof inputVariants> {
  invalid?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, size, invalid, ...props }, ref) => {
    return (
      <input ref={ref} className={cn(inputVariants({ size, invalid }), className)} {...props} />
    );
  }
);
Input.displayName = 'Input';


