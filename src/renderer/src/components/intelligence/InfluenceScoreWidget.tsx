// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect, useState, useCallback } from 'react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Progress,
  Badge,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  Button,
} from '../ui';
import {
  Zap,
  TrendingUp,
  Users,
  Network,
  Crown,
  Award,
  Info,
  RefreshCw,
} from 'lucide-react';
import { logger } from '../../utils/logger';
import { LoadingSpinner } from '../LoadingSpinner';
import { relationshipClient } from '../../ipc/clients';

/**
 * Influence metrics from backend intelligence service
 */
interface InfluenceMetrics {
  overall_score: number; // 0-1 scale
  centrality_measures: {
    betweenness: number; // Bridge connections
    closeness: number; // Average distance to others
    degree: number; // Direct connections
    pagerank: number; // Authority/importance
    eigenvector: number; // Connected to important nodes
  };
  network_position: {
    is_bridge: boolean;
    is_hub: boolean;
    cluster_coefficient: number;
    k_core: number; // Core group membership
  };
  interaction_metrics: {
    frequency_score: number; // How often they interact
    recency_score: number; // How recent interactions are
    diversity_score: number; // Variety of interaction types
    initiation_rate: number; // How often they initiate contact
  };
  social_metrics: {
    mutual_connections: number;
    exclusive_connections: number; // Unique to this person
    introduction_potential: number; // Likelihood to make intros
    event_attendance: number; // Social activity level
  };
  influence_factors: Array<{
    factor: string;
    impact: 'positive' | 'negative' | 'neutral';
    weight: number;
    description: string;
  }>;
}

/**
 * Comparison data for benchmarking
 */
interface InfluenceBenchmark {
  percentile: number; // Where this person ranks (0-100)
  network_average: number;
  top_performers: Array<{
    id: string;
    name: string;
    score: number;
  }>;
  trend: {
    direction: 'up' | 'down' | 'stable';
    change_rate: number; // Change over time
    period_days: number;
  };
}

interface InfluenceScoreWidgetProps {
  contactId: string;
  compact?: boolean; // Compact view for dashboards
  showDetails?: boolean; // Show detailed breakdown
  showComparison?: boolean; // Show benchmark comparison
  className?: string;
  onScoreClick?: (contactId: string, score: number) => void;
}

export const InfluenceScoreWidget: React.FC<InfluenceScoreWidgetProps> = ({
  contactId,
  compact = false,
  showDetails = true,
  showComparison = false,
  className,
  onScoreClick,
}) => {
  const [influenceData, setInfluenceData] = useState<InfluenceMetrics | null>(
    null
  );
  const [benchmarkData, setBenchmarkData] = useState<InfluenceBenchmark | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch influence data from backend
  const fetchInfluenceData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      logger.info('Fetching influence metrics', { contactId });

      // Get influence metrics (this would be a new IPC handler)
      const influenceResult = (await relationshipClient.getInfluenceMetrics(
        contactId
      )) as any;

      if (influenceResult.success) {
        setInfluenceData(influenceResult.data);
      } else {
        throw new Error(
          influenceResult.error || 'Failed to fetch influence data'
        );
      }

      // Get benchmark data if requested
      if (showComparison) {
        const benchmarkResult = (await relationshipClient.getInfluenceBenchmark(
          contactId
        )) as any;

        if (benchmarkResult.success) {
          setBenchmarkData(benchmarkResult.data);
        }
      }
    } catch (err) {
      logger.error('Failed to fetch influence data', { error: err });
      setError(err instanceof Error ? err.message : 'Unknown error occurred');
    } finally {
      setLoading(false);
    }
  }, [contactId, showComparison]);

  // Initial data load
  useEffect(() => {
    fetchInfluenceData();
  }, [fetchInfluenceData]);

  // Get score color based on value
  const getScoreColor = (score: number) => {
    if (score >= 0.8)
      return {
        bg: 'bg-error-100',
        text: 'text-error-700',
        progress: 'bg-error-500',
      };
    if (score >= 0.6)
      return {
        bg: 'bg-warning-100',
        text: 'text-warning-800',
        progress: 'bg-warning-600',
      };
    if (score >= 0.4)
      return {
        bg: 'bg-info-100',
        text: 'text-info-700',
        progress: 'bg-info-600',
      };
    return {
      bg: 'bg-gray-100',
      text: 'text-gray-600',
      progress: 'bg-gray-400',
    };
  };

  // Get influence level label
  const getInfluenceLevel = (score: number) => {
    if (score >= 0.9) return { label: 'Exceptional', icon: Crown };
    if (score >= 0.8) return { label: 'Very High', icon: Award };
    if (score >= 0.6) return { label: 'High', icon: TrendingUp };
    if (score >= 0.4) return { label: 'Moderate', icon: Users };
    if (score >= 0.2) return { label: 'Low', icon: Network };
    return { label: 'Minimal', icon: Zap };
  };

  if (loading) {
    return (
      <Card className={className}>
        <CardContent className="p-6">
          <div className="flex items-center gap-3">
            <LoadingSpinner size="sm" centered={false} />
            <span className="text-sm text-muted-foreground">
              Calculating influence...
            </span>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className={className}>
        <CardContent className="p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-error-600">
              <Zap className="h-4 w-4" />
              <span className="text-sm">Error loading influence score</span>
            </div>
            <Button variant="ghost" size="sm" onClick={fetchInfluenceData}>
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!influenceData) return null;

  const scoreColor = getScoreColor(influenceData.overall_score);
  const influenceLevel = getInfluenceLevel(influenceData.overall_score);
  const IconComponent = influenceLevel.icon;

  // Compact view for dashboards
  if (compact) {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <Card
              className={`${className} cursor-pointer hover:shadow-md transition-shadow`}
              onClick={() =>
                onScoreClick?.(contactId, influenceData.overall_score)
              }
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <IconComponent className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium text-sm">Influence</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      className={`${scoreColor.bg} ${scoreColor.text} text-xs`}
                    >
                      {(influenceData.overall_score * 100).toFixed(0)}%
                    </Badge>
                    {benchmarkData && (
                      <div className="text-xs text-muted-foreground">
                        {benchmarkData.percentile}th percentile
                      </div>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </TooltipTrigger>
          <TooltipContent>
            <div className="space-y-1">
              <div className="font-medium">
                {influenceLevel.label} Influence
              </div>
              <div className="text-sm">
                Score: {(influenceData.overall_score * 100).toFixed(1)}%
              </div>
              {benchmarkData && (
                <div className="text-sm">
                  Rank: {benchmarkData.percentile}th percentile
                </div>
              )}
            </div>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return (
    <Card className={className}>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Zap className="h-5 w-5" />
            Influence Score
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger>
                  <Info className="h-4 w-4 text-muted-foreground" />
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">
                  <p className="text-sm">
                    Influence score combines network centrality, interaction
                    patterns, and social metrics to measure this contact's
                    potential impact within your network.
                  </p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
          <Button variant="ghost" size="sm" onClick={fetchInfluenceData}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Main Score Display */}
        <div className="text-center space-y-4">
          <div className="flex items-center justify-center gap-3">
            <IconComponent className="h-8 w-8 text-muted-foreground" />
            <div>
              <div className="text-4xl font-bold">
                {(influenceData.overall_score * 100).toFixed(0)}%
              </div>
              <div className={`text-sm font-medium ${scoreColor.text}`}>
                {influenceLevel.label} Influence
              </div>
            </div>
          </div>

          <Progress
            value={influenceData.overall_score * 100}
            className="w-full h-2"
          />

          {benchmarkData && (
            <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <span>
                {benchmarkData.percentile}th percentile in your network
              </span>
              {benchmarkData.trend.direction !== 'stable' && (
                <Badge
                  variant="outline"
                  className={
                    benchmarkData.trend.direction === 'up'
                      ? 'text-success-600'
                      : 'text-error-600'
                  }
                >
                  {benchmarkData.trend.direction === 'up' ? '↗' : '↘'}
                  {benchmarkData.trend.change_rate.toFixed(1)}%
                </Badge>
              )}
            </div>
          )}
        </div>

        {/* Detailed Breakdown */}
        {showDetails && (
          <div className="space-y-4">
            {/* Centrality Measures */}
            <div>
              <h4 className="font-medium mb-3 flex items-center gap-2">
                <Network className="h-4 w-4" />
                Network Centrality
              </h4>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span>Betweenness</span>
                    <span className="font-medium">
                      {(
                        influenceData.centrality_measures.betweenness * 100
                      ).toFixed(0)}
                      %
                    </span>
                  </div>
                  <Progress
                    value={influenceData.centrality_measures.betweenness * 100}
                    className="h-1"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span>Closeness</span>
                    <span className="font-medium">
                      {(
                        influenceData.centrality_measures.closeness * 100
                      ).toFixed(0)}
                      %
                    </span>
                  </div>
                  <Progress
                    value={influenceData.centrality_measures.closeness * 100}
                    className="h-1"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span>PageRank</span>
                    <span className="font-medium">
                      {(
                        influenceData.centrality_measures.pagerank * 100
                      ).toFixed(0)}
                      %
                    </span>
                  </div>
                  <Progress
                    value={influenceData.centrality_measures.pagerank * 100}
                    className="h-1"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span>Eigenvector</span>
                    <span className="font-medium">
                      {(
                        influenceData.centrality_measures.eigenvector * 100
                      ).toFixed(0)}
                      %
                    </span>
                  </div>
                  <Progress
                    value={influenceData.centrality_measures.eigenvector * 100}
                    className="h-1"
                  />
                </div>
              </div>
            </div>

            {/* Network Position Indicators */}
            <div>
              <h4 className="font-medium mb-3">Network Position</h4>
              <div className="flex gap-2 flex-wrap">
                {influenceData.network_position.is_bridge && (
                  <Badge variant="outline" className="text-purple-600">
                    Bridge Contact
                  </Badge>
                )}
                {influenceData.network_position.is_hub && (
                  <Badge variant="outline" className="text-info-600">
                    Network Hub
                  </Badge>
                )}
                {influenceData.network_position.k_core > 3 && (
                  <Badge variant="outline" className="text-success-600">
                    Core Network
                  </Badge>
                )}
              </div>
            </div>

            {/* Key Influence Factors */}
            {influenceData.influence_factors.length > 0 && (
              <div>
                <h4 className="font-medium mb-3">Key Factors</h4>
                <div className="space-y-2">
                  {influenceData.influence_factors
                    .slice(0, 3)
                    .map((factor, index) => (
                      <div key={index} className="flex items-center gap-3">
                        <div
                          className={`w-2 h-2 rounded-full ${
                            factor.impact === 'positive'
                              ? 'bg-success-600'
                              : factor.impact === 'negative'
                                ? 'bg-error-500'
                                : 'bg-gray-400'
                          }`}
                        />
                        <div className="flex-1">
                          <div className="text-sm font-medium">
                            {factor.factor}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {factor.description}
                          </div>
                        </div>
                        <div className="text-sm font-medium">
                          {(factor.weight * 100).toFixed(0)}%
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Social Metrics Summary */}
        <div className="grid grid-cols-2 gap-4 pt-4 border-t">
          <div className="text-center">
            <div className="text-2xl font-bold text-info-600">
              {influenceData.social_metrics.mutual_connections}
            </div>
            <div className="text-xs text-muted-foreground">
              Mutual Connections
            </div>
          </div>

          <div className="text-center">
            <div className="text-2xl font-bold text-purple-600">
              {(
                influenceData.interaction_metrics.frequency_score * 100
              ).toFixed(0)}
              %
            </div>
            <div className="text-xs text-muted-foreground">
              Interaction Rate
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default InfluenceScoreWidget;
