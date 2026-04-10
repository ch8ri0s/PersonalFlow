// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect, useState, useCallback } from 'react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Progress,
  Button,
  Tabs,
  TabsList,
  TabsTrigger,
} from '../ui';
import { AlertTriangle, Activity, RefreshCw } from 'lucide-react';
import { logger } from '../../utils/logger';
import { LoadingSpinner } from '../LoadingSpinner';
import { relationshipClient } from '../../ipc/clients';
import { getHealthColor } from './utils/healthDashboardHelpers';
import { HealthScoreCard } from './components/HealthScoreCard';
import { OverviewTab } from './components/OverviewTab';
import { SegmentsTab } from './components/SegmentsTab';
import { TrendsTab } from './components/TrendsTab';
import { RecommendationsTab } from './components/RecommendationsTab';
import type {
  NetworkHealthMetrics,
  NetworkTimeSeriesData,
  NetworkHealthDashboardProps,
} from './types/networkHealthTypes';

// Helper to determine granularity based on timeframe
const getGranularity = (timeframe: string): string => {
  if (timeframe === 'week') return 'day';
  if (timeframe === 'month') return 'week';
  return 'month';
};

// Helper to fetch health metrics
async function fetchHealthMetrics(
  userId: string | undefined,
  showRecommendations: boolean
): Promise<NetworkHealthMetrics> {
  logger.info('Fetching network health metrics', { userId });

  const result = (await relationshipClient.getNetworkHealth({
    userId,
    includeSegments: true,
    includeRecommendations: showRecommendations,
  })) as any;

  if (!result.success) {
    throw new Error(result.error || 'Failed to fetch network health data');
  }

  return result.data;
}

// Helper to fetch trends data
async function fetchTrendsData(
  userId: string | undefined,
  timeframe: string
): Promise<NetworkTimeSeriesData[]> {
  const result = (await relationshipClient.getNetworkTrends({
    userId,
    timeframe,
    granularity: getGranularity(timeframe),
  })) as any;

  return result.success ? result.data.time_series || [] : [];
}

// Custom hook for fetching network health data
function useNetworkHealthData(
  userId: string | undefined,
  timeframe: 'week' | 'month' | 'quarter' | 'year',
  showRecommendations: boolean,
  showTrends: boolean
) {
  const [healthData, setHealthData] = useState<NetworkHealthMetrics | null>(
    null
  );
  const [, setTimeSeriesData] = useState<NetworkTimeSeriesData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchHealthData = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const data = await fetchHealthMetrics(userId, showRecommendations);
      setHealthData(data);

      if (showTrends) {
        const trends = await fetchTrendsData(userId, timeframe);
        setTimeSeriesData(trends);
      }
    } catch (err) {
      logger.error('Failed to fetch network health data', { error: err });
      setError(err instanceof Error ? err.message : 'Unknown error occurred');
    } finally {
      setLoading(false);
    }
  }, [userId, timeframe, showRecommendations, showTrends]);

  useEffect(() => {
    fetchHealthData();
  }, [fetchHealthData]);

  return { healthData, loading, error, refetch: fetchHealthData };
}

// Loading state component
const LoadingState: React.FC<{ className?: string }> = ({ className }) => (
  <Card className={className}>
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        <Activity className="h-5 w-5" />
        Network Health Dashboard
      </CardTitle>
    </CardHeader>
    <CardContent className="flex items-center justify-center h-96">
      <div className="text-center space-y-4">
        <LoadingSpinner size="lg" centered={false} />
        <p className="text-sm text-muted-foreground">
          Analyzing your network health...
        </p>
        <Progress value={60} className="w-64" />
      </div>
    </CardContent>
  </Card>
);

// Error state component
const ErrorState: React.FC<{
  className?: string;
  error: string;
  onRetry: () => void;
}> = ({ className, error, onRetry }) => (
  <Card className={className}>
    <CardHeader>
      <CardTitle className="flex items-center gap-2 text-error-600">
        <AlertTriangle className="h-5 w-5" />
        Dashboard Error
      </CardTitle>
    </CardHeader>
    <CardContent className="text-center space-y-4">
      <p className="text-sm text-muted-foreground">{error}</p>
      <Button onClick={onRetry} variant="outline">
        <RefreshCw className="h-4 w-4 mr-2" />
        Retry Analysis
      </Button>
    </CardContent>
  </Card>
);

// Build stats array for HealthScoreCard
const buildHealthStats = (metrics: NetworkHealthMetrics['metrics']) => [
  {
    value: metrics.connectivity.total_contacts,
    label: 'Total Contacts',
    color: 'text-info-600',
  },
  {
    value: metrics.engagement.active_contacts,
    label: 'Active This Quarter',
    color: 'text-success-600',
  },
  {
    value: metrics.diversity.industry_spread,
    label: 'Industries',
    color: 'text-purple-600',
  },
  {
    value: metrics.growth.new_contacts_30d,
    label: 'New This Month',
    color: 'text-warning-600',
  },
];

// Dashboard content when data is loaded
const DashboardContent: React.FC<{
  healthData: NetworkHealthMetrics;
  showTrends: boolean;
  showRecommendations: boolean;
  onActionClick?: (action: string, context: any) => void;
  onContactSegmentClick?: (segment: string, filters: any) => void;
}> = ({
  healthData,
  showTrends,
  showRecommendations,
  onActionClick,
  onContactSegmentClick,
}) => {
  const [selectedTab, setSelectedTab] = useState('overview');

  return (
    <>
      <HealthScoreCard
        score={healthData.overall_health_score}
        grade={healthData.health_grade}
        healthColor={getHealthColor(healthData.overall_health_score)}
        stats={buildHealthStats(healthData.metrics)}
      />

      <Tabs
        value={selectedTab}
        onValueChange={setSelectedTab}
        className="w-full"
      >
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="segments">Segments</TabsTrigger>
          {showTrends && <TabsTrigger value="trends">Trends</TabsTrigger>}
          {showRecommendations && (
            <TabsTrigger value="recommendations">Actions</TabsTrigger>
          )}
        </TabsList>

        <OverviewTab metrics={healthData.metrics} />
        <SegmentsTab
          segments={healthData.segments}
          onContactSegmentClick={onContactSegmentClick}
        />
        {showTrends && <TrendsTab trends={healthData.trends} />}
        {showRecommendations && (
          <RecommendationsTab
            recommendations={healthData.recommendations}
            onActionClick={onActionClick}
          />
        )}
      </Tabs>
    </>
  );
};

export const NetworkHealthDashboard: React.FC<NetworkHealthDashboardProps> = ({
  userId,
  timeframe = 'month',
  showRecommendations = true,
  showTrends = true,
  className,
  onActionClick,
  onContactSegmentClick,
}) => {
  const { healthData, loading, error, refetch } = useNetworkHealthData(
    userId,
    timeframe,
    showRecommendations,
    showTrends
  );

  if (loading) return <LoadingState className={className} />;
  if (error)
    return <ErrorState className={className} error={error} onRetry={refetch} />;
  if (!healthData) return null;

  return (
    <div className={`space-y-6 ${className}`}>
      <DashboardContent
        healthData={healthData}
        showTrends={showTrends}
        showRecommendations={showRecommendations}
        onActionClick={onActionClick}
        onContactSegmentClick={onContactSegmentClick}
      />
    </div>
  );
};

export default NetworkHealthDashboard;
