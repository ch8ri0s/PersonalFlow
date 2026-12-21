// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

import { Avatar, AvatarFallback } from '../../../ui';
import { SensitiveLockIndicator } from '../../privacy/SensitiveLockIndicator';
import type { DisplayCompany } from '../normalizeCompany';

interface NameCellProps {
  company: DisplayCompany;
  onNavigate: (companyId: string) => void;
  /** Story 72.1: private from AI assistants — shows the lock beside the name. */
  sensitive?: boolean;
}

export const NameCell: React.FC<NameCellProps> = ({
  company,
  onNavigate,
  sensitive = false,
}) => (
  <div
    className="flex items-center space-x-3 py-2 cursor-pointer hover:bg-accent/50 -mx-4 px-4 rounded-md transition-colors"
    onClick={() => onNavigate(company.id)}
    data-testid={`virtualized-companies-table-row-${company.id}`}
    role="button"
    tabIndex={0}
    onKeyDown={(e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onNavigate(company.id);
      }
    }}
  >
    <Avatar
      className="h-8 w-8"
      data-testid={`virtualized-companies-table-avatar-${company.id}`}
    >
      <AvatarFallback className="text-xs bg-action-accent text-action-primary dark:bg-action-primary/20 dark:text-action-primary">
        {company.name ? company.name.substring(0, 2).toUpperCase() : '??'}
      </AvatarFallback>
    </Avatar>
    <div className="flex-1 min-w-0">
      <p
        className="flex items-center gap-1 text-sm font-medium text-foreground"
        data-testid={`virtualized-companies-table-name-${company.id}`}
      >
        <span className="truncate">{company.name || 'Unknown Company'}</span>
        {sensitive && <SensitiveLockIndicator />}
      </p>
      {company.domain && (
        <p
          className="text-xs text-muted-foreground truncate"
          data-testid={`virtualized-companies-table-domain-${company.id}`}
        >
          {company.domain}
        </p>
      )}
    </div>
  </div>
);
