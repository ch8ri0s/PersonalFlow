// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

import { Avatar, AvatarFallback } from '../../../ui';
import type { DisplayCompany } from '../normalizeCompany';

interface NameCellProps {
  company: DisplayCompany;
  onNavigate: (companyId: string) => void;
}

export const NameCell: React.FC<NameCellProps> = ({ company, onNavigate }) => (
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
        className="text-sm font-medium text-foreground truncate"
        data-testid={`virtualized-companies-table-name-${company.id}`}
      >
        {company.name || 'Unknown Company'}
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
