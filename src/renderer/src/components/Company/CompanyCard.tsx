import React from 'react';
import {
  Globe,
  User,
  DollarSign,
  MapPin,
  TrendingUp,
  Search,
  ExternalLink,
  BarChart3,
} from 'lucide-react';
import { Button, Card, CardContent, Badge } from '../../ui';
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

interface CompanyCardProps {
  company: Company;
  analysis?: CompanyAnalysis;
  onAnalyze: (company: Company) => void;
}

const CompanyCard: React.FC<CompanyCardProps> = ({
  company,
  analysis,
  onAnalyze,
}) => {
  const { tCompanies } = useTranslation();

  const getFinancialHealthColor = (health?: string) => {
    switch (health) {
      case 'strong':
        return 'bg-green-50 text-green-800';
      case 'moderate':
        return 'bg-yellow-50 text-yellow-800';
      case 'weak':
        return 'bg-red-50 text-red-800';
      default:
        return 'bg-muted text-muted-foreground';
    }
  };

  const getTrendColor = (trend?: string) => {
    switch (trend) {
      case 'growing':
        return 'text-green-600';
      case 'stable':
        return 'text-blue-primary';
      case 'declining':
        return 'text-red-600';
      default:
        return 'text-muted-foreground';
    }
  };

  return (
    <Card className="hover:shadow-md transition-shadow cursor-pointer bg-background border border-border">
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              <h3 className="font-medium text-foreground">
                {company.name}
              </h3>
              {analysis && analysis.financialHealth && (
                <Badge
                  className={getFinancialHealthColor(
                    analysis.financialHealth
                  )}
                >
                  {tCompanies(analysis.financialHealth)}
                </Badge>
              )}
            </div>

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
                  <span className="truncate">
                    {company.revenue}
                  </span>
                </div>
              )}
              {company.country && (
                <div className="flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  <span className="truncate">
                    {company.country}
                  </span>
                </div>
              )}
              {company.stockSymbol && (
                <div className="flex items-center gap-1">
                  <TrendingUp
                    className={`w-3 h-3 ${getTrendColor(analysis?.growthTrend)}`}
                  />
                  <span className="truncate">
                    {company.stockSymbol}
                  </span>
                </div>
              )}
              {company.industry && (
                <div className="flex items-center gap-1">
                  <BarChart3 className="w-3 h-3" />
                  <span className="truncate">
                    {company.industry}
                  </span>
                </div>
              )}
            </div>

            {analysis?.category && (
              <div className="mt-2">
                <Badge variant="outline" className="text-xs">
                  {analysis.category}
                </Badge>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 ml-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onAnalyze(company)}
              className="flex items-center gap-1"
            >
              <Search className="w-3 h-3" />
              {tCompanies('analyze')}
            </Button>

            {company.domain && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  window.open(`https://${company.domain}`, '_blank')
                }
                className="flex items-center gap-1"
              >
                <ExternalLink className="w-3 h-3" />
              </Button>
            )}
          </div>
        </div>

        {analysis?.description && (
          <div className="mt-3 p-3 bg-muted rounded-lg">
            <p className="text-sm text-foreground">
              {analysis.description}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default CompanyCard;