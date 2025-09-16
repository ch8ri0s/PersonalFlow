import React from 'react';
import {
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../ui';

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
  return (
    <div className="flex gap-3">
      <div className="flex-1">
        <Input
          placeholder="Search companies..."
          value={searchTerm}
          onChange={(e) => onSearchChange(e.target.value)}
          className="w-full"
        />
      </div>
      <Select value={selectedIndustry} onValueChange={onIndustryChange}>
        <SelectTrigger className="w-40">
          <SelectValue placeholder="Industry" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Industries</SelectItem>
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