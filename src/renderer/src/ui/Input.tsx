import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/utils';

const inputVariants = cva(
  [
    'w-full rounded-[var(--radius-md)]',
    'bg-[color-mix(in_oklab,_var(--color-gray-100)_60%,_#fff)] dark:bg-[color-mix(in_oklab,_var(--color-gray-800)_50%,_#000)]',
    'text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]',
    'placeholder:text-[var(--color-gray-400)]',
    // Borderless default, rely on background + shadow
    'border-0 shadow-inner',
    // Focus treatment: bright ring + subtle outer shadow
    'focus-visible:outline-none u-focus-ring focus:shadow-sm',
    'disabled:opacity-[var(--opacity-disabled)] disabled:cursor-not-allowed',
    'transition-[background,box-shadow,color] duration-[var(--transition-base)] ease-[var(--easing-standard)]',
  ].join(' '),
  {
    variants: {
      size: {
        sm: 'h-8 px-2 text-sm',
        md: 'h-10 px-3 text-sm',
        lg: 'h-11 px-3 text-base',
      },
      invalid: {
        true: 'ring-2 ring-[color-mix(in_oklab,_var(--color-error-500)_60%,_transparent)]',
        false: '',
      },
      tone: {
        default: '',
        subtle: 'bg-[color-mix(in_oklab,_var(--color-gray-100)_40%,_#fff)]',
      },
    },
    defaultVariants: {
      size: 'md',
      invalid: false,
      tone: 'default',
    },
  }
);

export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'>,
    VariantProps<typeof inputVariants> {
  invalid?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, size, invalid, tone, ...props }, ref) => {
    return (
      <input ref={ref} className={cn(inputVariants({ size, invalid, tone }), className)} {...props} />
    );
  }
);
Input.displayName = 'Input';


