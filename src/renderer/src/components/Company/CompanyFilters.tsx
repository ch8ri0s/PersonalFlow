import React from 'react';
import {
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../ui';
import { useTranslation } from '../../hooks/useTranslation';

interface CompanyFiltersProps {
  searchTerm: string;
  selectedIndustry: string;
  industries: string[];
  onSearchChange: (search: string) => void;
  onIndustryChange: (industry: string) => void;
}

const CompanyFilters: React.FC<CompanyFiltersProps> = ({
  searchTerm,
  selectedIndustry,
  industries,
  onSearchChange,
  onIndustryChange,
}) => {
  const { tCompanies } = useTranslation();

  return (
    <div className="flex gap-3">
      <div className="flex-1">
        <Input
          placeholder={tCompanies('searchCompanies')}
          value={searchTerm}
          onChange={(e) => onSearchChange(e.target.value)}
          className="w-full"
        />
      </div>
      <Select value={selectedIndustry} onValueChange={onIndustryChange}>
        <SelectTrigger className="w-40">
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