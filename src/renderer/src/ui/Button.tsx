import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 select-none disabled:opacity-[var(--opacity-disabled)] disabled:cursor-not-allowed transition-colors duration-[var(--transition-base)] ease-[var(--easing-standard)] rounded-[var(--radius-md)] px-3 py-2 text-sm focus-visible:outline-none u-focus-ring',
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--color-brand-600)] text-white hover:bg-[var(--color-brand-700)] dark:bg-[var(--color-brand-600)] dark:hover:bg-[var(--color-brand-700)]',
        secondary:
          'bg-[var(--surface-subtle)] text-[var(--color-gray-800)] hover:bg-[var(--color-brand-50)] dark:text-[var(--color-gray-100)] dark:hover:bg-[var(--hover-bg-dark)]',
        ghost:
          'bg-transparent text-[var(--color-gray-800)] hover:bg-[var(--hover-bg)] dark:text-[var(--color-gray-100)] dark:hover:bg-[var(--hover-bg-dark)]',
        outline:
          'bg-transparent text-[var(--color-gray-800)] border border-[color-mix(in_oklab,_var(--color-gray-400)_40%,_transparent)] hover:bg-[var(--hover-bg)] dark:text-[var(--color-gray-100)] dark:hover:bg-[var(--hover-bg-dark)]',
        destructive:
          'bg-[var(--color-error-600)] text-white hover:bg-[var(--color-error-500)]',
      },
      size: {
        sm: 'h-8 px-2.5 text-xs rounded-[var(--radius-sm)]',
        md: 'h-9 px-3 text-sm',
        lg: 'h-10 px-4 text-sm rounded-[var(--radius-lg)]',
        icon: 'h-10 w-10 p-0',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
    );
  }
);
Button.displayName = 'Button';

export default Button;


