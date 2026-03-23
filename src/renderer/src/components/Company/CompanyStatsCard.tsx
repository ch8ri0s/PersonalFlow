// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from '../../hooks';

interface CompanyAnalysis {
  financialHealth?: 'strong' | 'moderate' | 'weak';
}

interface CompanyStatsCardProps {
  totalCompanies: number;
  analyzedCount: number;
  analyses: CompanyAnalysis[];
  industriesCount: number;
  'data-testid'?: string;
}

const CompanyStatsCard: React.FC<CompanyStatsCardProps> = ({
  totalCompanies,
  analyzedCount,
  analyses,
  industriesCount,
  'data-testid': dataTestId,
}) => {
  const { tCompanies } = useTranslation();
  const strongHealthCount = analyses.filter(
    (a) => a.financialHealth === 'strong'
  ).length;

  return (
    <div
      data-testid={dataTestId || 'company-stats-card'}
      className="flex-shrink-0 p-4 border-b border-border"
    >
      <div className="grid grid-cols-4 gap-4">
        <div data-testid="company-stats-card-total" className="text-center">
          <div className="text-2xl font-bold text-foreground">
            {totalCompanies}
          </div>
          <div className="text-xs text-muted-foreground">
            {tCompanies('totalCompanies')}
          </div>
        </div>
        <div data-testid="company-stats-card-analyzed" className="text-center">
          <div className="text-2xl font-bold text-action-primary">
            {analyzedCount}
          </div>
          <div className="text-xs text-muted-foreground">
            {tCompanies('analyzed')}
          </div>
        </div>
        <div data-testid="company-stats-card-strong" className="text-center">
          <div className="text-2xl font-bold text-success-600">
            {strongHealthCount}
          </div>
          <div className="text-xs text-muted-foreground">
            {tCompanies('strongHealth')}
          </div>
        </div>
        <div
          data-testid="company-stats-card-industries"
          className="text-center"
        >
          <div className="text-2xl font-bold text-action-primary">
            {industriesCount}
          </div>
          <div className="text-xs text-muted-foreground">
            {tCompanies('industries')}
          </div>
        </div>
      </div>
    </div>
  );
};

export default CompanyStatsCard;
