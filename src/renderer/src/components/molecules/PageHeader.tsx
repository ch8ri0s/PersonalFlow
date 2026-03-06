// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { cn } from '../../lib/utils';

export interface PageHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string;
  description?: string;
  /** Optional left-side children below the title */
  children?: React.ReactNode;
  /** Actions shown on the right side (e.g., buttons, menus) */
  actions?: React.ReactNode;
  /** Optional element aligned to the far right below actions (e.g., filters) */
  rightSlot?: React.ReactNode;
}

/**
 * PageHeader (Molecule)
 * - Attio/Stripe-inspired: no borders; spacing and subtle color for hierarchy
 * - Uses tokens for color, spacing, typography; dark-mode aware
 * - Keeps layout responsibilities minimal; consumers pass actions and slots
 */
export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  description,
  actions,
  rightSlot,
  children,
  className,
  ...rest
}) => {
  return (
    <header
      className={cn(
        'w-full',
        // spacing & layout
        'flex flex-col gap-[var(--spacing-3)]',
        // subtle separation from content via space, not lines
        'pb-[var(--spacing-3)]',
        className
      )}
      {...rest}
    >
      <div className="flex items-start justify-between gap-[var(--spacing-3)]">
        <div className="min-w-0">
          <h1
            className="truncate text-[15px] font-medium text-foreground"
            style={{
              fontVariantLigatures: 'no-contextual',
              fontFeatureSettings: '"calt" 0',
            }}
          >
            {title}
          </h1>
          {description ? (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 items-center gap-[var(--spacing-3)]">
            {actions}
          </div>
        ) : null}
      </div>

      {(children || rightSlot) && (
        <div className="flex items-start justify-between gap-[var(--spacing-3)]">
          <div className="min-w-0 flex-1">{children}</div>
          {rightSlot ? <div className="shrink-0">{rightSlot}</div> : null}
        </div>
      )}
    </header>
  );
};

export default PageHeader;
