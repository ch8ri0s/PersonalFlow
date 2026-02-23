// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Card, CardContent, Badge } from '../../ui';
import { useTranslation } from '../../hooks';
import { CompanyDetails } from './components/CompanyDetails';
import { CompanyActions } from './components/CompanyActions';
import { getFinancialHealthColor } from './utils/companyCardHelpers';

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

interface CompanyCardProps {
  company: Company;
  analysis?: CompanyAnalysis;
  onAnalyze: (company: Company) => void;
  'data-testid'?: string;
}

const CompanyCard: React.FC<CompanyCardProps> = ({
  company,
  analysis,
  onAnalyze,
  'data-testid': dataTestId,
}) => {
  const { tCompanies } = useTranslation();

  return (
    <Card
      data-testid={dataTestId || `company-card-${company.id}`}
      className="hover:shadow-md transition-shadow cursor-pointer bg-background border border-border"
    >
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              <h3
                data-testid={`company-card-name-${company.id}`}
                className="font-medium text-foreground"
              >
                {company.name}
              </h3>
              {analysis?.financialHealth && (
                <Badge
                  data-testid={`company-card-health-${company.id}`}
                  className={getFinancialHealthColor(analysis.financialHealth)}
                >
                  {tCompanies(analysis.financialHealth)}
                </Badge>
              )}
            </div>

            <CompanyDetails company={company} analysis={analysis} />

            {analysis?.category && (
              <div className="mt-2">
                <Badge variant="outline" className="text-xs">
                  {analysis.category}
                </Badge>
              </div>
            )}
          </div>

          <CompanyActions company={company} onAnalyze={onAnalyze} />
        </div>

        {analysis?.description && (
          <div
            data-testid={`company-card-description-${company.id}`}
            className="mt-3 p-3 bg-muted rounded-lg"
          >
            <p className="text-sm text-foreground">{analysis.description}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default CompanyCard;
