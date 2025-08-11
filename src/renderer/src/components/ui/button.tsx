import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '../../utils/cn';

const buttonVariants = cva(
  // Core: no borders/shadows; rely on focus ring utility
  'inline-flex items-center justify-center whitespace-nowrap rounded-[var(--radius-md)] text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-[var(--opacity-disabled)] u-focus-ring',
  {
    variants: {
      variant: {
        // Keep default for primary actions only
        default:
          'bg-[var(--color-brand-600)] text-white hover:bg-[color-mix(in_oklab,var(--color-brand-600)_85%,#000_15%)]',
        destructive:
          'bg-[var(--color-error-600)] text-white hover:bg-[color-mix(in_oklab,var(--color-error-600)_85%,#000_15%)]',
        // Strip-friendly variants
        outline:
          'bg-transparent text-[var(--color-gray-800)] dark:text-[var(--color-gray-100)] hover:bg-[var(--hover-bg)] dark:hover:bg-[var(--hover-bg-dark)]',
        secondary:
          'bg-[var(--surface-tint)] text-[var(--color-gray-800)] hover:bg-[var(--hover-bg)]',
        ghost:
          'bg-transparent text-[var(--color-gray-800)] dark:text-[var(--color-gray-100)] hover:bg-[var(--hover-bg)] dark:hover:bg-[var(--hover-bg-dark)]',
        link: 'text-[var(--color-brand-700)] underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-9 px-3',
        sm: 'h-8 px-2',
        lg: 'h-10 px-4',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'outline',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };
