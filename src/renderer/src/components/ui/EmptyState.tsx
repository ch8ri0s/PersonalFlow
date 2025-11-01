/**
 * EmptyState Component
 * Provides a consistent, visually appealing empty state UI
 * Inspired by Attio CRM's empty state patterns
 */

import React from 'react';
import { LucideIcon } from 'lucide-react';
import { Button } from '../../ui/shadcn/button';
import { cn } from '../../lib/utils';

export interface EmptyStateProps {
  /** Icon to display */
  icon?: LucideIcon;
  /** Title of the empty state */
  title: string;
  /** Description text */
  description?: string;
  /** Primary action button */
  action?: {
    label: string;
    onClick: () => void;
    icon?: LucideIcon;
  };
  /** Secondary action button */
  secondaryAction?: {
    label: string;
    onClick: () => void;
    variant?: 'outline' | 'ghost' | 'link';
  };
  /** Size variant */
  size?: 'sm' | 'md' | 'lg';
  /** Additional className */
  className?: string;
  /** Test ID */
  'data-testid'?: string;
}

const sizeStyles = {
  sm: {
    container: 'py-8',
    icon: 'h-8 w-8 mb-2',
    title: 'text-base',
    description: 'text-xs',
  },
  md: {
    container: 'py-12',
    icon: 'h-12 w-12 mb-3',
    title: 'text-lg',
    description: 'text-sm',
  },
  lg: {
    container: 'py-16',
    icon: 'h-16 w-16 mb-4',
    title: 'text-xl',
    description: 'text-base',
  },
};

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  action,
  secondaryAction,
  size = 'md',
  className,
  'data-testid': dataTestId,
}) => {
  const styles = sizeStyles[size];
  const ActionIcon = action?.icon;

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center',
        styles.container,
        className
      )}
      data-testid={dataTestId}
      role="status"
      aria-live="polite"
    >
      {/* Icon */}
      {Icon && (
        <div
          className={cn(
            styles.icon,
            'text-muted-foreground/40 mb-3'
          )}
          aria-hidden="true"
        >
          <Icon className="w-full h-full" strokeWidth={1.5} />
        </div>
      )}

      {/* Title */}
      <h3
        className={cn(
          'font-semibold text-foreground mb-2',
          styles.title
        )}
      >
        {title}
      </h3>

      {/* Description */}
      {description && (
        <p
          className={cn(
            'text-muted-foreground max-w-sm mb-4',
            styles.description
          )}
        >
          {description}
        </p>
      )}

      {/* Actions */}
      {(action || secondaryAction) && (
        <div className="flex items-center gap-2 mt-2">
          {action && (
            <Button
              onClick={action.onClick}
              size={size === 'sm' ? 'sm' : 'default'}
              data-testid={`${dataTestId}-action`}
            >
              {ActionIcon && <ActionIcon className="mr-2 h-4 w-4" aria-hidden="true" />}
              {action.label}
            </Button>
          )}

          {secondaryAction && (
            <Button
              onClick={secondaryAction.onClick}
              variant={secondaryAction.variant || 'outline'}
              size={size === 'sm' ? 'sm' : 'default'}
              data-testid={`${dataTestId}-secondary-action`}
            >
              {secondaryAction.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
};
