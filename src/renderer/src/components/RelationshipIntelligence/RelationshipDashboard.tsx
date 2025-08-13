import React, { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Progress,
  Badge,
} from '../../ui';
import { logger } from '../../utils/logger';

interface RelationshipAnalysis {
  id: string;
  contact_id: string;
  relationship_score: number;
  relationship_label: 'Strong' | 'Moderate' | 'Weak' | 'Inactive';
  last_contacted?: string;
  next_action?: string;
  analysis_date: string;
  communication_stats: {
    email_threads: number;
    replies_sent: number;
    replies_received: number;
    meeting_count: number;
    avg_response_time?: number;
    communication_frequency: number;
    last_contact_days_ago: number;
    response_rate: number;
  };
  insights: {
    strongest_indicator: string;
    concerns: string[];
    opportunities: string[];
    relationship_trend?: 'improving' | 'stable' | 'declining';
    engagement_level: 'high' | 'medium' | 'low';
  };
  raw_analysis_data?: any;
  llm_confidence: number;
  created_at: number;
  updated_at: number;
}

interface ActionItem {
  contactId: string;
  contactName: string;
  action: string;
  score: number;
}

interface DashboardData {
  totalAnalyzed: number;
  strongRelationships: number;
  moderateRelationships: number;
  weakRelationships: number;
  inactiveRelationships: number;
  recentAnalyses: RelationshipAnalysis[];
  topActionItems: ActionItem[];
}

interface StatsData {
  totalAnalyzed: number;
  distributionByLabel: {
    strong: number;
    moderate: number;
    weak: number;
    inactive: number;
  };
  pendingActions: number;
  lastAnalysisDate: string | null;
}

export const RelationshipDashboard: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(
    null
  );
  const [statsData, setStatsData] = useState<StatsData | null>(null);
  const [activeTab, setActiveTab] = useState('overview');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);

      const [dashboardResponse, statsResponse] = await Promise.all([
        window.api.invoke('relationship:getDashboard'),
        window.api.invoke('relationship:getStats'),
      ]);

      if (dashboardResponse.success) {
        setDashboardData(dashboardResponse.data);
      }

      if (statsResponse.success) {
        setStatsData(statsResponse.data);
      }

      if (!dashboardResponse.success && !statsResponse.success) {
        toast.error('Failed to load relationship dashboard data');
      }
    } catch (error) {
      logger.error('Error loading dashboard data:', { error });
      toast.error('Failed to load relationship dashboard data');
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyzeAll = async () => {
    try {
      setAnalyzing(true);

      const response = await window.api.invoke('relationship:analyzeBulk');

      if (response.success) {
        toast.success(
          `Successfully analyzed ${response.data?.length || 0} contacts`
        );
        // Reload data after successful analysis
        await loadData();
      } else {
        toast.error('Failed to analyze contact relationships');
      }
    } catch (error) {
      logger.error('Error analyzing contacts:', { error });
      toast.error('Failed to analyze contact relationships');
    } finally {
      setAnalyzing(false);
    }
  };

  const getScoreColor = (score: number): string => {
    if (score >= 0.8) return 'text-green-600';
    if (score >= 0.5) return 'text-blue-600';
    if (score >= 0.2) return 'text-yellow-600';
    return 'text-red-600';
  };

  const getScoreBadgeVariant = (label: string) => {
    switch (label) {
      case 'Strong':
        return 'default';
      case 'Moderate':
        return 'subtle';
      case 'Weak':
        return 'outline';
      case 'Inactive':
        return 'error';
      default:
        return 'subtle';
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div
          className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"
          role="progressbar"
          data-testid="loading-spinner"
        />
      </div>
    );
  }

  const needsAttention =
    (dashboardData?.weakRelationships || 0) +
    (dashboardData?.inactiveRelationships || 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-start">
        <div>
          <h1 className="text-3xl font-bold">Relationship Intelligence</h1>
          <p className="text-muted-foreground mt-1">
            AI-powered insights into your professional relationships
          </p>
        </div>
        <Button
          onClick={handleAnalyzeAll}
          disabled={analyzing}
          className="min-w-[160px]"
        >
          {analyzing ? 'Analyzing...' : 'Analyze All Contacts'}
        </Button>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Analyzed
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {dashboardData?.totalAnalyzed || 0}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Strong Relationships
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {dashboardData?.strongRelationships || 0}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Needs Attention
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600">
              {needsAttention}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Action Items
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">
              {statsData?.pendingActions || 0}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Content Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="action-items">Action Items</TabsTrigger>
          <TabsTrigger value="recent-analysis">Recent Analysis</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Relationship Distribution</CardTitle>
              <CardDescription>
                Breakdown of relationship strength across your contacts
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3">
                <div>
                  <div className="flex justify-between text-sm mb-1">
                    <span>
                      Strong ({dashboardData?.strongRelationships || 0})
                    </span>
                    <span className="text-green-600 font-medium">
                      {dashboardData?.totalAnalyzed
                        ? Math.round(
                            ((dashboardData.strongRelationships || 0) /
                              dashboardData.totalAnalyzed) *
                              100
                          )
                        : 0}
                      %
                    </span>
                  </div>
                  <Progress
                    value={
                      dashboardData?.totalAnalyzed
                        ? ((dashboardData.strongRelationships || 0) /
                            dashboardData.totalAnalyzed) *
                          100
                        : 0
                    }
                    className="h-2"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-sm mb-1">
                    <span>
                      Moderate ({dashboardData?.moderateRelationships || 0})
                    </span>
                    <span className="text-blue-600 font-medium">
                      {dashboardData?.totalAnalyzed
                        ? Math.round(
                            ((dashboardData.moderateRelationships || 0) /
                              dashboardData.totalAnalyzed) *
                              100
                          )
                        : 0}
                      %
                    </span>
                  </div>
                  <Progress
                    value={
                      dashboardData?.totalAnalyzed
                        ? ((dashboardData.moderateRelationships || 0) /
                            dashboardData.totalAnalyzed) *
                          100
                        : 0
                    }
                    className="h-2"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-sm mb-1">
                    <span>Weak ({dashboardData?.weakRelationships || 0})</span>
                    <span className="text-yellow-600 font-medium">
                      {dashboardData?.totalAnalyzed
                        ? Math.round(
                            ((dashboardData.weakRelationships || 0) /
                              dashboardData.totalAnalyzed) *
                              100
                          )
                        : 0}
                      %
                    </span>
                  </div>
                  <Progress
                    value={
                      dashboardData?.totalAnalyzed
                        ? ((dashboardData.weakRelationships || 0) /
                            dashboardData.totalAnalyzed) *
                          100
                        : 0
                    }
                    className="h-2"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-sm mb-1">
                    <span>
                      Inactive ({dashboardData?.inactiveRelationships || 0})
                    </span>
                    <span className="text-red-600 font-medium">
                      {dashboardData?.totalAnalyzed
                        ? Math.round(
                            ((dashboardData.inactiveRelationships || 0) /
                              dashboardData.totalAnalyzed) *
                              100
                          )
                        : 0}
                      %
                    </span>
                  </div>
                  <Progress
                    value={
                      dashboardData?.totalAnalyzed
                        ? ((dashboardData.inactiveRelationships || 0) /
                            dashboardData.totalAnalyzed) *
                          100
                        : 0
                    }
                    className="h-2"
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="action-items" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Recommended Actions</CardTitle>
              <CardDescription>
                AI-generated recommendations for strengthening relationships
              </CardDescription>
            </CardHeader>
            <CardContent>
              {dashboardData?.topActionItems &&
              dashboardData.topActionItems.length > 0 ? (
                <div className="space-y-3">
                  {dashboardData.topActionItems.map((item, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between p-3 bg-muted rounded-lg"
                    >
                      <div>
                        <p className="font-medium">{item.contactName}</p>
                        <p className="text-sm text-muted-foreground">
                          {item.action}
                        </p>
                      </div>
                      <div className="text-right">
                        <div
                          className={`text-sm font-medium ${getScoreColor(item.score)}`}
                        >
                          {Math.round(item.score * 100)}%
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground text-center py-8">
                  No action items available. Run analysis to generate
                  recommendations.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="recent-analysis" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Recent Analysis</CardTitle>
              <CardDescription>
                Latest relationship insights and scores
              </CardDescription>
            </CardHeader>
            <CardContent>
              {dashboardData?.recentAnalyses &&
              dashboardData.recentAnalyses.length > 0 ? (
                <div className="space-y-4">
                  {dashboardData.recentAnalyses.map((analysis) => (
                    <div
                      key={analysis.id}
                      className="border rounded-lg p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium">Contact Analysis</p>
                          <p className="text-sm text-muted-foreground">
                            {new Date(
                              analysis.analysis_date
                            ).toLocaleDateString()}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={getScoreBadgeVariant(
                              analysis.relationship_label
                            )}
                          >
                            {analysis.relationship_label}
                          </Badge>
                          <span
                            className={`text-lg font-bold ${getScoreColor(analysis.relationship_score)}`}
                          >
                            {Math.round(analysis.relationship_score * 100)}%
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-4 text-sm">
                        <div>
                          <span className="text-muted-foreground">
                            Email Threads:{' '}
                          </span>
                          <span className="font-medium">
                            {analysis.communication_stats.email_threads} threads
                          </span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">
                            Meetings:{' '}
                          </span>
                          <span className="font-medium">
                            {analysis.communication_stats.meeting_count}{' '}
                            meetings
                          </span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">
                            Replies:{' '}
                          </span>
                          <span className="font-medium">
                            {analysis.communication_stats.replies_received}{' '}
                            replies
                          </span>
                        </div>
                      </div>

                      <div>
                        <p className="text-sm text-muted-foreground mb-1">
                          Key Insight:
                        </p>
                        <p className="text-sm">
                          {analysis.insights.strongest_indicator}
                        </p>
                      </div>

                      {analysis.next_action && (
                        <div>
                          <p className="text-sm text-muted-foreground mb-1">
                            Recommended Action:
                          </p>
                          <p className="text-sm font-medium">
                            {analysis.next_action}
                          </p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground text-center py-8">
                  No analysis data available. Run analysis to see insights.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};
