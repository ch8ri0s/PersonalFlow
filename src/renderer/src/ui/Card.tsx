// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { cn } from '../lib/utils';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md' | 'lg';
  elevation?: 'none' | 'sm' | 'md';
}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ className, padding = 'md', elevation = 'sm', ...props }, ref) => {
    const pad =
      padding === 'none'
        ? 'p-0'
        : padding === 'sm'
          ? 'p-3'
          : padding === 'lg'
            ? 'p-6'
            : 'p-4';

    const shadow =
      elevation === 'none'
        ? 'shadow-none'
        : elevation === 'md'
          ? 'shadow-md'
          : 'shadow-sm';

    return (
      <div
        ref={ref}
        className={cn(
          // Surface & typography tokens
          'rounded-[var(--radius-lg)] bg-transparent text-card-foreground',
          // Replace borders with subtle elevation
          `${shadow} transition-shadow duration-200 ease-in-out`,
          // Hover affordance (desktop)
          'hover:shadow-md',
          // Padding control
          pad,
          className
        )}
        {...props}
      />
    );
  }
);
Card.displayName = 'Card';

export const CardHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('mb-3', className)} {...props} />
);

export const CardTitle = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) => (
  <h3
    className={cn('text-sm font-semibold text-card-foreground', className)}
    {...props}
  />
);

export const CardDescription = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) => (
  <p className={cn('text-sm text-muted-foreground', className)} {...props} />
);

export const CardContent = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div data-slot="card-content" className={cn('mt-2', className)} {...props} />
);

export const CardFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('mt-4', className)} {...props} />
);
