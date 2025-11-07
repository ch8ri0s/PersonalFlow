import React from 'react';
import { Building2, Loader2 } from 'lucide-react';
import CompanyCard from './CompanyCard';
import { useTranslation } from '../../hooks/useTranslation';

interface Company {
  id: string;
  name: string;
  domain?: string;
  ceo?: string;
  revenue?: string;
  country?: string;
  stockSymbol?: string;
  industry?: string;
  sector?: string;
  employees?: number;
  founded?: number;
  description?: string;
  lastUpdated?: string;
  confidence?: number;
  sources?: string[];
}

interface CompanyAnalysis {
  company: Company;
  category: string;
  description?: string;
  marketCap?: string;
  competitors?: string[];
  recentNews?: string[];
  financialHealth?: 'strong' | 'moderate' | 'weak';
  growthTrend?: 'growing' | 'stable' | 'declining';
}

interface CompanyListProps {
  companies: Company[];
  analyses: CompanyAnalysis[];
  isLoading: boolean;
  onAnalyzeCompany: (company: Company) => void;
}

const CompanyList: React.FC<CompanyListProps> = ({
  companies,
  analyses,
  isLoading,
  onAnalyzeCompany,
}) => {
  const { tCompanies } = useTranslation();
  const getCompanyAnalysis = (companyId: string) => {
    return analyses.find((a) => a.company.id === companyId);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="w-6 h-6 animate-spin mr-2" />
        {tCompanies('loadingCompanies')}
      </div>
    );
  }

  if (companies.length === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        <Building2 className="w-12 h-12 mx-auto mb-3 opacity-50" />
        <p>{tCompanies('noCompaniesFound')}</p>
        <p className="text-xs">
          {tCompanies('companiesAutomaticallyExtracted')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {companies.map((company) => {
        const analysis = getCompanyAnalysis(company.id);
        return (
          <CompanyCard
            key={company.id}
            company={company}
            analysis={analysis}
            onAnalyze={onAnalyzeCompany}
          />
        );
      })}
    </div>
  );
};

export default CompanyList;