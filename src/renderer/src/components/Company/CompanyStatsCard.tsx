import React from 'react';
import { useTranslation } from '../../hooks/useTranslation';

interface CompanyAnalysis {
  financialHealth?: 'strong' | 'moderate' | 'weak';
}

interface CompanyStatsCardProps {
  totalCompanies: number;
  analyzedCount: number;
  analyses: CompanyAnalysis[];
  industriesCount: number;
}

const CompanyStatsCard: React.FC<CompanyStatsCardProps> = ({
  totalCompanies,
  analyzedCount,
  analyses,
  industriesCount,
}) => {
  const { tCompanies } = useTranslation();
  const strongHealthCount = analyses.filter((a) => a.financialHealth === 'strong').length;

  return (
    <div className="flex-shrink-0 p-4 border-b border-border">
      <div className="grid grid-cols-4 gap-4">
        <div className="text-center">
          <div className="text-2xl font-bold text-foreground">
            {totalCompanies}
          </div>
          <div className="text-xs text-muted-foreground">
            {tCompanies('totalCompanies')}
          </div>
        </div>
        <div className="text-center">
          <div className="text-2xl font-bold text-blue-primary">
            {analyzedCount}
          </div>
          <div className="text-xs text-muted-foreground">
            {tCompanies('analyzed')}
          </div>
        </div>
        <div className="text-center">
          <div className="text-2xl font-bold text-green-600">
            {strongHealthCount}
          </div>
          <div className="text-xs text-muted-foreground">
            {tCompanies('strongHealth')}
          </div>
        </div>
        <div className="text-center">
          <div className="text-2xl font-bold text-blue-primary">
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