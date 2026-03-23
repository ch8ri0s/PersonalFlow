// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  Globe,
  User,
  DollarSign,
  MapPin,
  TrendingUp,
  BarChart3,
} from 'lucide-react';
import { getTrendColor } from '../utils/companyCardHelpers';

interface Company {
  domain?: string;
  ceo?: string;
  revenue?: string;
  country?: string;
  stockSymbol?: string;
  industry?: string;
}

interface CompanyAnalysis {
  growthTrend?: 'growing' | 'stable' | 'declining';
}

interface CompanyDetailsProps {
  company: Company;
  analysis?: CompanyAnalysis;
}

export const CompanyDetails: React.FC<CompanyDetailsProps> = ({
  company,
  analysis,
}) => {
  return (
    <div className="grid grid-cols-2 gap-4 text-sm text-muted-foreground">
      {company.domain && (
        <div className="flex items-center gap-1">
          <Globe className="w-3 h-3" />
          <span className="truncate">{company.domain}</span>
        </div>
      )}
      {company.ceo && (
        <div className="flex items-center gap-1">
          <User className="w-3 h-3" />
          <span className="truncate">{company.ceo}</span>
        </div>
      )}
      {company.revenue && (
        <div className="flex items-center gap-1">
          <DollarSign className="w-3 h-3" />
          <span className="truncate">{company.revenue}</span>
        </div>
      )}
      {company.country && (
        <div className="flex items-center gap-1">
          <MapPin className="w-3 h-3" />
          <span className="truncate">{company.country}</span>
        </div>
      )}
      {company.stockSymbol && (
        <div className="flex items-center gap-1">
          <TrendingUp
            className={`w-3 h-3 ${getTrendColor(analysis?.growthTrend)}`}
          />
          <span className="truncate">{company.stockSymbol}</span>
        </div>
      )}
      {company.industry && (
        <div className="flex items-center gap-1">
          <BarChart3 className="w-3 h-3" />
          <span className="truncate">{company.industry}</span>
        </div>
      )}
    </div>
  );
};
