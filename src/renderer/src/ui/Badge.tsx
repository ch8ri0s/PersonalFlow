import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--color-brand-50)] text-[var(--color-brand-800)] dark:bg-[var(--color-brand-900)] dark:text-[var(--color-brand-100)]',
        subtle:
          'bg-[var(--surface-subtle)] text-[var(--color-gray-700)] dark:text-[var(--color-gray-200)]',
        outline:
          'border border-[var(--border-default)] text-[var(--color-gray-800)]',
        success:
          'bg-[var(--color-success-50)] text-[var(--color-success-800)]',
        warning:
          'bg-[var(--color-warning-50)] text-[var(--color-warning-800)]',
        error:
          'bg-[var(--color-error-50)] text-[var(--color-error-800)]',
      },
    },
    defaultVariants: { variant: 'default' },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, variant, ...props }, ref) => (
    <span ref={ref} className={cn(badgeVariants({ variant }), className)} {...props} />
  )
);
Badge.displayName = 'Badge';


