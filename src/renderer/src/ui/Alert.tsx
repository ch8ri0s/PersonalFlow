// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '../utils/cn';

const alertVariants = cva(
  'relative w-full rounded-[var(--radius-lg)] p-4 [&>svg~*]:pl-7 [&>svg+div]:translate-y-[-3px] [&>svg]:absolute [&>svg]:left-4 [&>svg]:top-4 [&>svg]:text-foreground',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--surface-contrast)] text-[var(--color-gray-800)] dark:text-[var(--color-gray-200)]',
        destructive:
          'bg-[var(--color-error-50)] dark:bg-[var(--color-error-900)]/20 text-[var(--color-error-800)] dark:text-[var(--color-error-200)] [&>svg]:text-[var(--color-error-500)] dark:[&>svg]:text-[var(--color-error-400)]',
        success:
          'bg-[var(--color-success-50)] dark:bg-[var(--color-success-900)]/20 text-[var(--color-success-800)] dark:text-[var(--color-success-200)] [&>svg]:text-[var(--color-success-500)] dark:[&>svg]:text-[var(--color-success-400)]',
        warning:
          'bg-[var(--color-warning-50)] dark:bg-[var(--color-warning-900)]/20 text-[var(--color-warning-800)] dark:text-[var(--color-warning-200)] [&>svg]:text-[var(--color-warning-500)] dark:[&>svg]:text-[var(--color-warning-400)]',
        info: 'bg-[var(--color-info-50)] dark:bg-[var(--color-info-900)]/20 text-[var(--color-info-800)] dark:text-[var(--color-info-200)] [&>svg]:text-[var(--color-info-500)] dark:[&>svg]:text-[var(--color-info-400)]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

const Alert = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>
>(({ className, variant, ...props }, ref) => (
  <div
    ref={ref}
    role="alert"
    className={cn(alertVariants({ variant }), className)}
    {...props}
  />
));
Alert.displayName = 'Alert';

const AlertTitle = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h5
    ref={ref}
    className={cn(
      'mb-1 font-medium text-sm leading-none tracking-tight',
      className
    )}
    {...props}
  />
));
AlertTitle.displayName = 'AlertTitle';

const AlertDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn('text-xs [&_p]:leading-relaxed', className)}
    {...props}
  />
));
AlertDescription.displayName = 'AlertDescription';

export { Alert, AlertTitle, AlertDescription };
