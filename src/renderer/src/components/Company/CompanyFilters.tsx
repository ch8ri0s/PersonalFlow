// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../ui';
import { useTranslation } from '../../hooks';

interface CompanyFiltersProps {
  searchTerm: string;
  selectedIndustry: string;
  industries: string[];
  onSearchChange: (search: string) => void;
  onIndustryChange: (industry: string) => void;
  'data-testid'?: string;
}

const CompanyFilters: React.FC<CompanyFiltersProps> = ({
  searchTerm,
  selectedIndustry,
  industries,
  onSearchChange,
  onIndustryChange,
  'data-testid': dataTestId,
}) => {
  const { tCompanies } = useTranslation();

  return (
    <div data-testid={dataTestId || 'company-filters'} className="flex gap-3">
      <div className="flex-1">
        <Input
          data-testid="company-filters-search"
          placeholder={tCompanies('searchCompanies')}
          value={searchTerm}
          onChange={(e) => onSearchChange(e.target.value)}
          className="w-full"
        />
      </div>
      <Select value={selectedIndustry} onValueChange={onIndustryChange}>
        <SelectTrigger data-testid="company-filters-industry" className="w-40">
          <SelectValue placeholder={tCompanies('industry')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{tCompanies('allIndustries')}</SelectItem>
          {industries.map((industry) => (
            <SelectItem key={industry} value={industry}>
              {industry}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
};

export default CompanyFilters;
