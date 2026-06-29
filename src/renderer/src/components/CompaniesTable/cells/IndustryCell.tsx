// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

import { Badge } from '../../../ui';
import type { DisplayCompany } from '../normalizeCompany';

interface IndustryCellProps {
  company: DisplayCompany;
}

export const IndustryCell: React.FC<IndustryCellProps> = ({ company }) => (
  <div
    className="py-2"
    data-testid={`virtualized-companies-table-industry-${company.id}`}
  >
    {company.industry && (
      <Badge variant="outline" className="text-xs">
        {company.industry}
      </Badge>
    )}
    {company.sector && company.sector !== company.industry && (
      <Badge variant="outline" className="text-xs ml-1">
        {company.sector}
      </Badge>
    )}
    {!company.industry && !company.sector && (
      <span className="text-muted-foreground text-sm">-</span>
    )}
  </div>
);
