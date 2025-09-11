import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, Progress, Badge, Button, Separator, ScrollArea, Tabs, TabsContent, TabsList, TabsTrigger } from '../ui';
import { TrendingUp, TrendingDown, Users, Network, Zap, AlertTriangle, CheckCircle, Clock, Target, Activity, RefreshCw, BarChart3, PieChart, Calendar, Building } from 'lucide-react';
import { logger } from '../../utils/logger';

/**
 * Network health metrics from backend
 */
interface NetworkHealthMetrics {
  overall_health_score: number; // 0-100 scale
  health_grade: 'A+' | 'A' | 'B+' | 'B' | 'C+' | 'C' | 'D' | 'F';
  metrics: {
    connectivity: {
      score: number;
      total_contacts: number;
      total_connections: number;
      network_density: number;
      clustering_coefficient: number;
    };
    engagement: {
      score: number;
      active_contacts: number; // Contacted in last 90 days
      avg_interaction_frequency: number; // Days between interactions
      stale_contacts: number; // Not contacted in 6+ months
      engagement_trend: 'improving' | 'stable' | 'declining';
    };
    diversity: {
      score: number;
      industry_spread: number; // Number of different industries
      role_diversity: number; // Variety of job roles
      geographic_spread: number; // Different locations
      seniority_balance: number; // Mix of junior/senior contacts
    };
    growth: {
      score: number;
      new_contacts_30d: number;
      new_connections_30d: number;
      growth_rate: number; // Month-over-month
      churn_rate: number; // Contacts lost/inactive
    };
  };
  trends: {
    period: 'week' | 'month' | 'quarter';
    changes: Array<{
      metric: string;
      change: number; // Percentage change
      direction: 'up' | 'down' | 'stable';
      significance: 'major' | 'minor' | 'negligible';
    }>;
  };
  recommendations: Array<{
    priority: 'high' | 'medium' | 'low';
    category: 'engagement' | 'growth' | 'diversity' | 'maintenance';
    title: string;
    description: string;
    impact_estimate: string;
    effort_level: 'low' | 'medium' | 'high';
    action_items: string[];
  }>;
  segments: {
    by_industry: Array<{
      industry: string;
      contact_count: number;
      avg_engagement: number;
      health_score: number;
    }>;
    by_role_seniority: Array<{
      level: 'junior' | 'mid' | 'senior' | 'executive' | 'c_level';
      contact_count: number;
      avg_influence: number;
      engagement_rate: number;
    }>;
    by_relationship_strength: Array<{
      strength: 'strong' | 'moderate' | 'weak';
      contact_count: number;
      percentage: number;
    }>;
  };
}

/**
 * Time series data for charts
 */
interface NetworkTimeSeriesData {
  date: string;
  total_contacts: number;
  active_contacts: number;
  new_contacts: number;
  interactions: number;
  health_score: number;
}

interface NetworkHealthDashboardProps {
  userId?: string;
  timeframe?: 'week' | 'month' | 'quarter' | 'year';
  showRecommendations?: boolean;
  showTrends?: boolean;
  className?: string;
  onActionClick?: (action: string, context: any) => void;
  onContactSegmentClick?: (segment: string, filters: any) => void;
}

export const NetworkHealthDashboard: React.FC<NetworkHealthDashboardProps> = ({
  userId,
  timeframe = 'month',
  showRecommendations = true,
  showTrends = true,
  className,
  onActionClick,
  onContactSegmentClick,
}) => {
  const [healthData, setHealthData] = useState<NetworkHealthMetrics | null>(null);
  const [timeSeriesData, setTimeSeriesData] = useState<NetworkTimeSeriesData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedTab, setSelectedTab] = useState('overview');

  // Fetch network health data
  const fetchHealthData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      
      logger.info('Fetching network health metrics', { userId, timeframe });

      // Get current health metrics
      const healthResult = await window.api.invoke('relationship:getNetworkHealth', {
        user_id: userId,
        include_segments: true,
        include_recommendations: showRecommendations,
      });

      if (healthResult.success) {
        setHealthData(healthResult.data);
      } else {
        throw new Error(healthResult.error || 'Failed to fetch network health data');
      }

      // Get time series data for trends
      if (showTrends) {
        const trendsResult = await window.api.invoke('relationship:getNetworkTrends', {
          user_id: userId,
          timeframe,
          granularity: timeframe === 'week' ? 'day' : timeframe === 'month' ? 'week' : 'month',
        });

        if (trendsResult.success) {
          setTimeSeriesData(trendsResult.data.time_series || []);
        }
      }
    } catch (err) {
      logger.error('Failed to fetch network health data', { error: err });
      setError(err instanceof Error ? err.message : 'Unknown error occurred');
    } finally {
      setLoading(false);
    }
  }, [userId, timeframe, showRecommendations, showTrends]);

  // Initial data load
  useEffect(() => {
    fetchHealthData();
  }, [fetchHealthData]);

  // Get health score color
  const getHealthColor = (score: number) => {
    if (score >= 90) return { bg: 'bg-green-100', text: 'text-green-800', border: 'border-green-200' };
    if (score >= 80) return { bg: 'bg-blue-100', text: 'text-blue-800', border: 'border-blue-200' };
    if (score >= 70) return { bg: 'bg-amber-100', text: 'text-amber-800', border: 'border-amber-200' };
    if (score >= 60) return { bg: 'bg-orange-100', text: 'text-orange-800', border: 'border-orange-200' };
    return { bg: 'bg-red-100', text: 'text-red-800', border: 'border-red-200' };
  };

  // Get trend icon and color
  const getTrendDisplay = (direction: string, significance: string) => {
    const isMajor = significance === 'major';
    
    if (direction === 'up') {
      return {
        icon: <TrendingUp className={`h-4 w-4 ${isMajor ? 'text-green-600' : 'text-green-500'}`} />,
        color: isMajor ? 'text-green-600' : 'text-green-500',
      };
    } else if (direction === 'down') {
      return {
        icon: <TrendingDown className={`h-4 w-4 ${isMajor ? 'text-red-600' : 'text-red-500'}`} />,
        color: isMajor ? 'text-red-600' : 'text-red-500',
      };
    } else {
      return {
        icon: <Activity className="h-4 w-4 text-gray-500" />,
        color: 'text-gray-500',
      };
    }
  };

  // Get priority color
  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'high':
        return 'bg-red-100 text-red-800';
      case 'medium':
        return 'bg-amber-100 text-amber-800';
      case 'low':
        return 'bg-blue-100 text-blue-800';
      default:
        return 'bg-gray-100 text-gray-600';
    }
  };

  if (loading) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-5 w-5" />
            Network Health Dashboard
          </CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-center h-96">
          <div className="text-center space-y-4">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
            <p className="text-sm text-muted-foreground">
              Analyzing your network health...
            </p>
            <Progress value={60} className="w-64" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-red-600">
            <AlertTriangle className="h-5 w-5" />
            Dashboard Error
          </CardTitle>
        </CardHeader>
        <CardContent className="text-center space-y-4">
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button onClick={fetchHealthData} variant="outline">
            <RefreshCw className="h-4 w-4 mr-2" />
            Retry Analysis
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!healthData) return null;

  const healthColor = getHealthColor(healthData.overall_health_score);

  return (
    <div className={`space-y-6 ${className}`}>
      {/* Overall Health Score */}
      <Card className={`${healthColor.border} border-2`}>
        <CardHeader className="text-center pb-3">
          <CardTitle className="flex items-center justify-center gap-2">
            <Activity className="h-6 w-6" />
            Network Health Score
          </CardTitle>
        </CardHeader>
        
        <CardContent className="text-center space-y-4">
          <div className={`inline-flex items-center justify-center w-32 h-32 rounded-full ${healthColor.bg} border-4 border-white shadow-lg`}>
            <div className="text-center">
              <div className={`text-4xl font-bold ${healthColor.text}`}>
                {healthData.overall_health_score}
              </div>
              <div className={`text-xl font-medium ${healthColor.text}`}>
                {healthData.health_grade}
              </div>
            </div>
          </div>
          
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6">
            <div className="text-center">
              <div className="text-2xl font-bold text-blue-600">
                {healthData.metrics.connectivity.total_contacts}
              </div>
              <div className="text-sm text-muted-foreground">Total Contacts</div>
            </div>
            
            <div className="text-center">
              <div className="text-2xl font-bold text-green-600">
                {healthData.metrics.engagement.active_contacts}
              </div>
              <div className="text-sm text-muted-foreground">Active This Quarter</div>
            </div>

            <div className="text-center">
              <div className="text-2xl font-bold text-purple-600">
                {healthData.metrics.diversity.industry_spread}
              </div>
              <div className="text-sm text-muted-foreground">Industries</div>
            </div>

            <div className="text-center">
              <div className="text-2xl font-bold text-amber-600">
                {healthData.metrics.growth.new_contacts_30d}
              </div>
              <div className="text-sm text-muted-foreground">New This Month</div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Detailed Metrics Tabs */}
      <Tabs value={selectedTab} onValueChange={setSelectedTab} className="w-full">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="segments">Segments</TabsTrigger>
          {showTrends && <TabsTrigger value="trends">Trends</TabsTrigger>}
          {showRecommendations && <TabsTrigger value="recommendations">Actions</TabsTrigger>}
        </TabsList>

        {/* Overview Tab */}
        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Connectivity Score */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Network className="h-4 w-4" />
                  Connectivity
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{healthData.metrics.connectivity.score}/100</div>
                <Progress value={healthData.metrics.connectivity.score} className="mt-2" />
                <div className="text-xs text-muted-foreground mt-1">
                  {healthData.metrics.connectivity.total_connections} connections
                </div>
              </CardContent>
            </Card>

            {/* Engagement Score */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Zap className="h-4 w-4" />
                  Engagement
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{healthData.metrics.engagement.score}/100</div>
                <Progress value={healthData.metrics.engagement.score} className="mt-2" />
                <div className="text-xs text-muted-foreground mt-1">
                  {healthData.metrics.engagement.stale_contacts} stale contacts
                </div>
              </CardContent>
            </Card>

            {/* Diversity Score */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Users className="h-4 w-4" />
                  Diversity
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{healthData.metrics.diversity.score}/100</div>
                <Progress value={healthData.metrics.diversity.score} className="mt-2" />
                <div className="text-xs text-muted-foreground mt-1">
                  {healthData.metrics.diversity.industry_spread} industries
                </div>
              </CardContent>
            </Card>

            {/* Growth Score */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <TrendingUp className="h-4 w-4" />
                  Growth
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{healthData.metrics.growth.score}/100</div>
                <Progress value={healthData.metrics.growth.score} className="mt-2" />
                <div className="text-xs text-muted-foreground mt-1">
                  {healthData.metrics.growth.growth_rate > 0 ? '+' : ''}{healthData.metrics.growth.growth_rate.toFixed(1)}% this month
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Segments Tab */}
        <TabsContent value="segments" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Industry Breakdown */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Building className="h-5 w-5" />
                  By Industry
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ScrollArea className="h-64">
                  <div className="space-y-3">
                    {healthData.segments.by_industry.map((segment, index) => (
                      <div
                        key={segment.industry}
                        className="flex items-center justify-between p-2 border rounded hover:bg-muted/50 cursor-pointer transition-colors"
                        onClick={() => onContactSegmentClick?.('industry', { industry: segment.industry })}
                      >
                        <div>
                          <div className="font-medium text-sm">{segment.industry}</div>
                          <div className="text-xs text-muted-foreground">
                            {segment.contact_count} contacts
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-medium">
                            Health: {segment.health_score}/100
                          </div>
                          <div className="text-xs text-muted-foreground">
                            Engagement: {(segment.avg_engagement * 100).toFixed(0)}%
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>

            {/* Seniority Breakdown */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Target className="h-5 w-5" />
                  By Seniority
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {healthData.segments.by_role_seniority.map((segment) => (
                    <div
                      key={segment.level}
                      className="flex items-center justify-between p-2 border rounded hover:bg-muted/50 cursor-pointer transition-colors"
                      onClick={() => onContactSegmentClick?.('seniority', { level: segment.level })}
                    >
                      <div>
                        <div className="font-medium text-sm capitalize">
                          {segment.level.replace('_', ' ')} Level
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {segment.contact_count} contacts
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-medium">
                          Avg Influence: {(segment.avg_influence * 100).toFixed(0)}%
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Engagement: {(segment.engagement_rate * 100).toFixed(0)}%
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Relationship Strength */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Zap className="h-5 w-5" />
                  Relationship Strength Distribution
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-3 gap-4">
                  {healthData.segments.by_relationship_strength.map((segment) => (
                    <div
                      key={segment.strength}
                      className="text-center p-4 border rounded hover:bg-muted/50 cursor-pointer transition-colors"
                      onClick={() => onContactSegmentClick?.('strength', { strength: segment.strength })}
                    >
                      <div className={`text-3xl font-bold ${
                        segment.strength === 'strong' ? 'text-green-600' :
                        segment.strength === 'moderate' ? 'text-amber-600' :
                        'text-red-600'
                      }`}>
                        {segment.contact_count}
                      </div>
                      <div className="text-sm font-medium capitalize mb-1">
                        {segment.strength} Relationships
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {segment.percentage.toFixed(1)}% of network
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Trends Tab */}
        {showTrends && (
          <TabsContent value="trends" className="space-y-4">
            {/* Trend Changes */}
            {healthData.trends.changes.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <BarChart3 className="h-5 w-5" />
                    Recent Changes ({healthData.trends.period})
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {healthData.trends.changes.map((change, index) => {
                      const trendDisplay = getTrendDisplay(change.direction, change.significance);
                      return (
                        <div
                          key={index}
                          className="flex items-center justify-between p-3 border rounded"
                        >
                          <div className="flex items-center gap-3">
                            {trendDisplay.icon}
                            <div>
                              <div className="font-medium text-sm">
                                {change.metric.replace('_', ' ').toUpperCase()}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {change.significance} change
                              </div>
                            </div>
                          </div>
                          <div className={`text-lg font-bold ${trendDisplay.color}`}>
                            {change.change > 0 ? '+' : ''}{change.change.toFixed(1)}%
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        )}

        {/* Recommendations Tab */}
        {showRecommendations && (
          <TabsContent value="recommendations" className="space-y-4">
            <ScrollArea className="h-96">
              <div className="space-y-4">
                {healthData.recommendations.length === 0 ? (
                  <Card>
                    <CardContent className="flex items-center justify-center py-12">
                      <div className="text-center space-y-3">
                        <CheckCircle className="h-12 w-12 text-green-500 mx-auto" />
                        <div>
                          <h3 className="text-lg font-medium text-green-700">Great Network Health!</h3>
                          <p className="text-sm text-muted-foreground">
                            No immediate action items. Keep up the great work!
                          </p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ) : (
                  healthData.recommendations.map((recommendation, index) => (
                    <Card key={index} className="hover:shadow-md transition-shadow">
                      <CardContent className="p-6">
                        <div className="flex items-start justify-between mb-4">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-2">
                              <Badge className={getPriorityColor(recommendation.priority)}>
                                {recommendation.priority} priority
                              </Badge>
                              <Badge variant="outline">
                                {recommendation.category}
                              </Badge>
                              <Badge variant="outline">
                                {recommendation.effort_level} effort
                              </Badge>
                            </div>
                            <h4 className="font-semibold text-lg mb-2">{recommendation.title}</h4>
                            <p className="text-sm text-muted-foreground mb-3">
                              {recommendation.description}
                            </p>
                            <div className="text-sm text-blue-600 bg-blue-50 p-2 rounded border">
                              💡 <strong>Expected Impact:</strong> {recommendation.impact_estimate}
                            </div>
                          </div>
                        </div>

                        <Separator className="my-4" />

                        <div className="space-y-3">
                          <h5 className="font-medium text-sm">Action Items:</h5>
                          <ul className="space-y-2">
                            {recommendation.action_items.map((item, itemIndex) => (
                              <li key={itemIndex} className="flex items-start gap-2 text-sm">
                                <div className="w-2 h-2 rounded-full bg-primary mt-2 shrink-0" />
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="flex justify-end mt-4">
                          <Button
                            onClick={() => onActionClick?.(recommendation.category, recommendation)}
                          >
                            Take Action
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))
                )}
              </div>
            </ScrollArea>
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
};

export default NetworkHealthDashboard;