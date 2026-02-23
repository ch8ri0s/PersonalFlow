// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { cn } from '../../lib/utils';
import { Card, CardContent, CardFooter } from '../../ui/Card';
import { PageHeader } from '../molecules/PageHeader';

export interface TableCardProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  /** Optional header children under title (e.g., filters) */
  headerChildren?: React.ReactNode;
  /** Optional right slot under actions (e.g., view options) */
  headerRightSlot?: React.ReactNode;
  /** Optional footer node */
  footer?: React.ReactNode;
  /** Elevation intensity mapped to Card */
  elevation?: 'none' | 'sm' | 'md';
  /** Content element id for aria-labelledby */
  contentId?: string;
}

/**
 * TableCard (Organism)
 * - Borderless container with subtle elevation
 * - Header via PageHeader (molecule) to keep composition clear
 * - Scroll-safe content area for large tables
 */
export const TableCard: React.FC<TableCardProps> = ({
  title,
  description,
  actions,
  headerChildren,
  headerRightSlot,
  footer,
  elevation = 'sm',
  className,
  children,
  contentId,
  ...rest
}) => {
  return (
    <Card className={cn('w-full', className)} elevation={elevation} {...rest}>
      <PageHeader
        title={title}
        description={description}
        actions={actions}
        rightSlot={headerRightSlot}
      >
        {headerChildren}
      </PageHeader>

      <CardContent>
        <div
          id={contentId}
          className="relative -mx-[var(--spacing-4)] px-[var(--spacing-4)]"
        >
          {/*
            Avoid borders; rely on spacing & subtle background. Keep table components
            responsible for their own internal spacing and virtualized heights.
          */}
          <div className="overflow-x-auto">{children}</div>
        </div>
      </CardContent>

      {footer ? <CardFooter>{footer}</CardFooter> : null}
    </Card>
  );
};

export default TableCard;
