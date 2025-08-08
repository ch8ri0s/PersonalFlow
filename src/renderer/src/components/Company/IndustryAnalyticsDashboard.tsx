import React from 'react';
import { logger } from '../../utils/logger';
import { 
  BarChart3, 
  TrendingUp, 
  Users, 
  Building2, 
  PieChart, 
  Zap,
  AlertTriangle,
  CheckCircle,
  Info,
  RefreshCw
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Progress } from '../ui/progress';

interface IndustryDistribution {
  industry: string;
  count: number;
  percentage: number;
  trend?: 'growing' | 'stable' | 'declining';
  companies: Array<{
    id: string;
    name: string;
    confidence_score?: number;
  }>;
}

interface PortfolioAnalysis {
  totalCompanies: number;
  topIndustry: string;
  industryDiversity: {
    score: number;
    description: string;
  };
  growingSectors: Array<{
    sector: string;
    growthRate: number;
    companyCount: number;
  }>;
  missingClassifications: number;
  confidenceDistribution: {
    high: number;
    medium: number;
    low: number;
  };
  recommendations: string[];
}

interface IndustryAnalyticsDashboardProps {
  className?: string;
}

const IndustryAnalyticsDashboard: React.FC<IndustryAnalyticsDashboardProps> = ({ className }) => {
  const [distribution, setDistribution] = React.useState<{
    distribution: IndustryDistribution[];
    summary: any;
  } | null>(null);
  const [portfolioAnalysis, setPortfolioAnalysis] = React.useState<PortfolioAnalysis | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);

  React.useEffect(() => {
    loadAnalytics();
  }, []);

  const loadAnalytics = async () => {
    try {
      setIsLoading(true);
      const [distributionResponse, portfolioResponse] = await Promise.all([
        window.api['company:getIndustryDistribution'](),
        window.api['company:getPortfolioAnalysis']()
      ]);

      if (distributionResponse.success) {
        setDistribution(distributionResponse.data);
      }

      if (portfolioResponse.success) {
        setPortfolioAnalysis(portfolioResponse.data);
      }
    } catch (error) {
      logger.error('Error loading industry analytics:', { error });
    } finally {
      setIsLoading(false);
    }
  };

  const getTrendIcon = (trend?: string) => {
    switch (trend) {
      case 'growing':
        return <TrendingUp className="h-3 w-3 text-green-500" />;
      case 'declining':
        return <TrendingUp className="h-3 w-3 text-red-500 rotate-180" />;
      default:
        return <div className="h-3 w-3" />;
    }
  };

  const getDiversityColor = (score: number) => {
    if (score >= 8) return 'text-green-600';
    if (score >= 6) return 'text-blue-600';
    if (score >= 4) return 'text-yellow-600';
    return 'text-red-600';
  };

  const getRecommendationIcon = (recommendation: string) => {
    if (recommendation.includes('diversif')) return <AlertTriangle className="h-4 w-4 text-yellow-500" />;
    if (recommendation.includes('classif')) return <Info className="h-4 w-4 text-blue-500" />;
    if (recommendation.includes('quality')) return <Zap className="h-4 w-4 text-purple-500" />;
    return <CheckCircle className="h-4 w-4 text-green-500" />;
  };

  if (isLoading) {
    return (
      <div className={`space-y-6 ${className}`}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map(i => (
            <Card key={i}>
              <CardContent className="p-6">
                <div className="animate-pulse">
                  <div className="h-4 bg-gray-200 rounded w-3/4 mb-2"></div>
                  <div className="h-6 bg-gray-200 rounded w-1/2"></div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={`space-y-6 ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
            <BarChart3 className="h-5 w-5" />
            Industry Analytics
          </h2>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
            Portfolio analysis and industry insights
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadAnalytics}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Refresh
        </Button>
      </div>

      {/* Summary Cards */}
      {portfolioAnalysis && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center">
                <Building2 className="h-8 w-8 text-blue-500" />
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-600 dark:text-gray-400">
                    Total Companies
                  </p>
                  <p className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                    {portfolioAnalysis.totalCompanies}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center">
                <PieChart className="h-8 w-8 text-green-500" />
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-600 dark:text-gray-400">
                    Top Industry
                  </p>
                  <p className="text-lg font-bold text-gray-900 dark:text-gray-100">
                    {portfolioAnalysis.topIndustry}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center">
                <TrendingUp className="h-8 w-8 text-purple-500" />
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-600 dark:text-gray-400">
                    Diversity Score
                  </p>
                  <p className={`text-2xl font-bold ${getDiversityColor(portfolioAnalysis.industryDiversity.score)}`}>
                    {portfolioAnalysis.industryDiversity.score.toFixed(1)}/10
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center">
                <AlertTriangle className="h-8 w-8 text-yellow-500" />
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-600 dark:text-gray-400">
                    Need Classification
                  </p>
                  <p className="text-2xl font-bold text-yellow-600">
                    {portfolioAnalysis.missingClassifications}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Industry Distribution */}
        {distribution && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <PieChart className="h-4 w-4" />
                Industry Distribution
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {distribution.distribution.slice(0, 6).map((industry, index) => (
                  <div key={industry.industry} className="flex items-center justify-between">
                    <div className="flex items-center gap-3 flex-1">
                      <div className="flex items-center gap-2">
                        {getTrendIcon(industry.trend)}
                        <span className="font-medium text-sm">{industry.industry}</span>
                      </div>
                      <div className="flex-1">
                        <Progress 
                          value={industry.percentage} 
                          className="h-2"
                        />
                      </div>
                    </div>
                    <div className="text-right ml-4">
                      <div className="text-sm font-bold">{industry.count}</div>
                      <div className="text-xs text-gray-500">{industry.percentage}%</div>
                    </div>
                  </div>
                ))}
                {distribution.distribution.length > 6 && (
                  <div className="text-xs text-gray-500 text-center pt-2">
                    +{distribution.distribution.length - 6} more industries
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Portfolio Health */}
        {portfolioAnalysis && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Zap className="h-4 w-4" />
                Portfolio Health
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Diversity Assessment */}
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-sm font-medium">Industry Diversity</span>
                  <Badge variant="outline" className={getDiversityColor(portfolioAnalysis.industryDiversity.score)}>
                    {portfolioAnalysis.industryDiversity.score.toFixed(1)}/10
                  </Badge>
                </div>
                <p className="text-xs text-gray-600 dark:text-gray-400">
                  {portfolioAnalysis.industryDiversity.description}
                </p>
              </div>

              {/* Confidence Distribution */}
              <div className="space-y-3">
                <h4 className="text-sm font-medium">Data Confidence</h4>
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-green-600">High Confidence</span>
                    <span>{portfolioAnalysis.confidenceDistribution.high}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-yellow-600">Medium Confidence</span>
                    <span>{portfolioAnalysis.confidenceDistribution.medium}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-red-600">Low Confidence</span>
                    <span>{portfolioAnalysis.confidenceDistribution.low}</span>
                  </div>
                </div>
              </div>

              {/* Growing Sectors */}
              {portfolioAnalysis.growingSectors.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-sm font-medium">Growing Sectors</h4>
                  <div className="space-y-1">
                    {portfolioAnalysis.growingSectors.slice(0, 3).map((sector, index) => (
                      <div key={index} className="flex justify-between items-center text-xs">
                        <span className="text-gray-600 dark:text-gray-400">{sector.sector}</span>
                        <div className="flex items-center gap-1">
                          <TrendingUp className="h-3 w-3 text-green-500" />
                          <span className="text-green-600">+{sector.growthRate}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Recommendations */}
      {portfolioAnalysis && portfolioAnalysis.recommendations.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle className="h-4 w-4" />
              AI Recommendations
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {portfolioAnalysis.recommendations.map((recommendation, index) => (
                <div key={index} className="flex items-start gap-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
                  {getRecommendationIcon(recommendation)}
                  <div className="flex-1">
                    <p className="text-sm text-gray-700 dark:text-gray-300">
                      {recommendation}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default IndustryAnalyticsDashboard;