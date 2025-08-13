import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--color-brand-50)] text-[var(--color-brand-800)] dark:bg-[var(--color-brand-900)] dark:text-[var(--color-brand-100)]',
        subtle:
          'bg-[color-mix(in_oklab,_var(--color-gray-100)_60%,_#fff)] text-[var(--color-gray-700)] dark:text-[var(--color-gray-200)]',
        outline:
          'ring-1 ring-[color-mix(in_oklab,_var(--color-gray-400)_40%,_transparent)] text-[var(--color-gray-800)]',
        success:
          'bg-[var(--color-success-50)] text-[var(--color-success-800)] shadow-[0_0_0_1px_theme(colors.green.200)]',
        warning:
          'bg-[var(--color-warning-50)] text-[var(--color-warning-800)] shadow-[0_0_0_1px_theme(colors.amber.200)]',
        error:
          'bg-[var(--color-error-50)] text-[var(--color-error-800)] shadow-[0_0_0_1px_theme(colors.red.200)]',
      },
      tone: {
        default: '',
        muted: 'opacity-80',
      },
    },
    defaultVariants: { variant: 'default', tone: 'default' },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, variant, tone, ...props }, ref) => (
    <span ref={ref} className={cn(badgeVariants({ variant, tone }), className)} {...props} />
  )
);
Badge.displayName = 'Badge';


