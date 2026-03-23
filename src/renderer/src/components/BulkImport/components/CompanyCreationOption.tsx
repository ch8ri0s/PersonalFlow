// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Building2 } from 'lucide-react';

interface CompanyCreationOptionProps {
  checked: boolean;
  onChange: (value: boolean) => void;
}

export const CompanyCreationOption: React.FC<CompanyCreationOptionProps> = ({
  checked,
  onChange,
}) => {
  return (
    <label className="flex items-start cursor-pointer">
      <input
        data-testid="import-options-panel-create-companies"
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 mr-3"
      />
      <div className="flex-1">
        <div className="flex items-center">
          <Building2 className="w-4 h-4 mr-2 text-muted-foreground" />
          <span className="font-medium text-sm text-foreground">
            Create Company Entities
          </span>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          Automatically create or link company entities when company field is
          present
        </p>
      </div>
    </label>
  );
};
