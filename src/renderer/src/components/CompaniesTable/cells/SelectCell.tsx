// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

import type { DisplayCompany } from '../normalizeCompany';

interface SelectCellProps {
  company: DisplayCompany;
  checked: boolean;
  onToggle: (companyId: string) => void;
}

export const SelectCell: React.FC<SelectCellProps> = ({
  company,
  checked,
  onToggle,
}) => (
  <div className="flex items-center justify-center py-2">
    <input
      type="checkbox"
      className="h-4 w-4 cursor-pointer accent-action-primary"
      checked={checked}
      onChange={() => onToggle(company.id)}
      onClick={(e) => e.stopPropagation()}
      aria-label={`Select ${company.name || 'company'}`}
      data-testid={`virtualized-companies-table-select-${company.id}`}
    />
  </div>
);
