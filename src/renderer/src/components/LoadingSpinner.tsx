// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../utils/cn';

type SpinnerSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface LoadingSpinnerProps {
  /** Spinner size: xs (16px), sm (24px), md (32px), lg (48px), xl (64px) */
  size?: SpinnerSize;
  /** Additional CSS classes for the outer container */
  className?: string;
  /** Whether to center the spinner horizontally and vertically in its container */
  centered?: boolean;
  /** Optional loading message displayed below the spinner */
  message?: string;
  /**
   * Render as a purely visual element (aria-hidden, no status role). Use when
   * the caller already provides a named live region (role="status", <output>,
   * aria-live) so screen readers don't announce two nested regions.
   */
  decorative?: boolean;
  'data-testid'?: string;
}

const sizeConfig: Record<
  SpinnerSize,
  { container: string; dot: string; count: number }
> = {
  xs: { container: 'h-4 w-4', dot: 'h-1 w-1', count: 8 },
  sm: { container: 'h-6 w-6', dot: 'h-1.5 w-1.5', count: 8 },
  md: { container: 'h-8 w-8', dot: 'h-1.5 w-1.5', count: 10 },
  lg: { container: 'h-12 w-12', dot: 'h-2 w-2', count: 10 },
  xl: { container: 'h-16 w-16', dot: 'h-2.5 w-2.5', count: 12 },
};

export const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({
  size = 'md',
  className,
  centered = true,
  message,
  decorative = false,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();
  const config = sizeConfig[size];

  const dots = Array.from({ length: config.count }, (_, i) => {
    const angle = (360 / config.count) * i;
    const delay = (1.2 / config.count) * i;
    return (
      <div
        key={`dot-${angle}`}
        className="absolute inset-0 flex justify-center"
        style={{ transform: `rotate(${angle}deg)` }}
      >
        <div
          className={cn(config.dot, 'rounded-full bg-current')}
          style={{
            animation: `dot-fade ${1.2}s ease-in-out ${delay}s infinite`,
          }}
        />
      </div>
    );
  });

  const spinner = (
    <div
      className={cn(
        config.container,
        'relative text-[var(--color-brand-600)] dark:text-[var(--color-brand-400)]',
        className
      )}
      {...(decorative
        ? { 'aria-hidden': true }
        : { role: 'status', 'aria-label': t('common.loading') })}
      data-testid={dataTestId || 'loading-spinner'}
    >
      {dots}
    </div>
  );

  if (!centered && !message) return spinner;

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center',
        centered && 'h-full w-full'
      )}
    >
      {spinner}
      {message && (
        <p className="mt-3 text-sm text-muted-foreground">{message}</p>
      )}
    </div>
  );
};
