import React, { useState, useEffect, useMemo } from 'react';
import { logger } from '../utils/logger';
import {
  BarChart3,
  TrendingUp,
  Users,
  Network,
  DollarSign,
  Calendar,
  Target,
  Zap,
  PieChart,
  Activity,
  Globe,
  Building2,
  Mail,
  Phone,
  MessageSquare,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Filter,
  Download,
  RefreshCw,
} from 'lucide-react';
import { cn } from '../utils/cn';

import { Card, CardContent, CardHeader, CardTitle } from '../ui';
import { Badge, Button } from '../ui';
import { Progress } from '../ui';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui';
import { DateRangePicker } from '../ui';

// Import separated components
import EngagementMetrics from './EngagementMetrics';
import NetworkAnalytics from './NetworkAnalytics';
import BusinessMetrics from './BusinessMetrics';

interface CompanyMetrics {
  engagement: {
    score: number;
    trend: 'up' | 'down' | 'stable';
    change: number;
    interactions: number;
    lastContact: string;
  };
  network: {
    totalConnections: number;
    strongConnections: number;
    networkReach: number;
    influence: number;
    clustering: number;
  };
  business: {
    opportunityScore: number;
    riskLevel: 'low' | 'medium' | 'high';
    dealPotential: number;
    competitivePosition: number;
    marketSize: string;
  };
  activity: {
    emailsSent: number;
    emailsReceived: number;
    meetings: number;
    callsMade: number;
    lastActivity: string;
  };
}

interface InteractionTimeline {
  date: string;
  type: 'email' | 'call' | 'meeting' | 'note' | 'linkedin';
  description: string;
  contact?: string;
  outcome?: string;
  priority: 'high' | 'medium' | 'low';
}

interface CompetitorAnalysis {
  competitor: string;
  marketShare: number;
  connectionOverlap: number;
  advantages: string[];
  weaknesses: string[];
}

interface OpportunityInsight {
  type: 'deal' | 'partnership' | 'hiring' | 'investment';
  title: string;
  description: string;
  probability: number;
  value: string;
  timeline: string;
  nextAction: string;
}

interface CompanyAnalyticsDashboardProps {
  companyId: string;
  companyName: string;
  entityId?: string;
  contacts: any[];
  observations: any[];
  relationships: any[];
  dateRange?: { from: Date; to: Date };
}

const CompanyAnalyticsDashboard: React.FC<CompanyAnalyticsDashboardProps> = ({
  companyId,
  companyName,
  entityId,
  contacts,
  observations,
  relationships,
  dateRange,
}) => {
  const [metrics, setMetrics] = useState<CompanyMetrics | null>(null);
  const [timeline, setTimeline] = useState<InteractionTimeline[]>([]);
  const [competitors, setCompetitors] = useState<CompetitorAnalysis[]>([]);
  const [opportunities, setOpportunities] = useState<OpportunityInsight[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTimeframe, setSelectedTimeframe] = useState<
    'week' | 'month' | 'quarter' | 'year'
  >('month');
  const [refreshing, setRefreshing] = useState(false);

  // Derive interactions from contacts and observations
  const interactions = useMemo(() => {
    const contactInteractions = contacts.map((contact) => ({
      id: `contact-${contact.id}`,
      type: 'contact',
      contact_id: contact.id,
      date: contact.updated_at || contact.created_at,
      description: `Contact: ${contact.first_name} ${contact.last_name}`,
      direction: 'outbound',
    }));

    const observationInteractions = observations.map((obs) => ({
      id: `observation-${obs.id}`,
      type: 'note',
      contact_id: obs.entity_id,
      date: obs.created_at,
      description: obs.content?.substring(0, 100) + '...',
      direction: 'internal',
    }));

    return [...contactInteractions, ...observationInteractions].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }, [contacts, observations]);

  useEffect(() => {
    loadAnalytics();
  }, [companyId, selectedTimeframe, dateRange]);

  const loadAnalytics = async () => {
    setLoading(true);

    try {
      // Calculate metrics based on available data
      const calculatedMetrics = calculateMetrics();
      setMetrics(calculatedMetrics);

      // Generate interaction timeline
      const interactionTimeline = generateTimeline();
      setTimeline(interactionTimeline);

      // Generate competitor analysis
      const competitorData = await generateCompetitorAnalysis();
      setCompetitors(competitorData);

      // Generate opportunity insights
      const opportunityData = generateOpportunities();
      setOpportunities(opportunityData);
    } catch (error) {
      logger.error('Error loading analytics:', { error });
    } finally {
      setLoading(false);
    }
  };

  const calculateMetrics = (): CompanyMetrics => {
    // Engagement Score
    let engagementScore = 0;
    engagementScore += Math.min(contacts.length * 15, 45); // Up to 45 for contacts
    engagementScore += Math.min(observations.length * 3, 25); // Up to 25 for knowledge
    engagementScore += Math.min(relationships.length * 8, 30); // Up to 30 for relationships

    // Network metrics
    const totalConnections = relationships.length;
    const strongConnections = relationships.filter(
      (r) => r.strength > 0.7
    ).length;
    const networkReach = totalConnections * 2.5; // Estimated reach
    const influence = strongConnections / Math.max(totalConnections, 1);
    const clustering =
      relationships.length > 1
        ? relationships.reduce((sum, r) => sum + r.strength, 0) /
          relationships.length
        : 0;

    // Business metrics
    const hasFinancialData = observations.some(
      (o) => o.category === 'financial'
    );
    const hasRecentActivity = contacts.some(
      (c) =>
        new Date(c.updated_at) > new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    );

    let opportunityScore = 50; // Base score
    if (hasFinancialData) opportunityScore += 20;
    if (hasRecentActivity) opportunityScore += 15;
    if (strongConnections > 0) opportunityScore += 15;

    return {
      engagement: {
        score: Math.min(engagementScore, 100),
        trend: 'up', // Would be calculated from historical data
        change: 12,
        interactions: contacts.length + observations.length,
        lastContact:
          contacts.length > 0
            ? Math.max(
                ...contacts.map((c) => new Date(c.updated_at).getTime())
              ).toString()
            : new Date().toISOString(),
      },
      network: {
        totalConnections,
        strongConnections,
        networkReach: Math.round(networkReach),
        influence: Math.round(influence * 100),
        clustering: Math.round(clustering * 100),
      },
      business: {
        opportunityScore: Math.min(opportunityScore, 100),
        riskLevel:
          opportunityScore > 70
            ? 'low'
            : opportunityScore > 40
              ? 'medium'
              : 'high',
        dealPotential: Math.round(opportunityScore * 0.8),
        competitivePosition: 65,
        marketSize: hasFinancialData ? 'Large' : 'Medium',
      },
      activity: {
        emailsSent: Math.floor(Math.random() * 50) + 10,
        emailsReceived: Math.floor(Math.random() * 30) + 5,
        meetings: Math.floor(Math.random() * 10) + 1,
        callsMade: Math.floor(Math.random() * 20) + 2,
        lastActivity: new Date(
          Date.now() - Math.random() * 7 * 24 * 60 * 60 * 1000
        ).toISOString(),
      },
    };
  };

  const generateTimeline = (): InteractionTimeline[] => {
    // Generate mock timeline data based on actual interactions
    return interactions.slice(0, 10).map((interaction, index) => ({
      date: interaction.date,
      type: interaction.type as any,
      description: interaction.description,
      contact: interaction.contact_id
        ? `Contact ${interaction.contact_id}`
        : undefined,
      outcome:
        Math.random() > 0.7
          ? 'Positive'
          : Math.random() > 0.4
            ? 'Neutral'
            : 'Follow-up needed',
      priority: index < 3 ? 'high' : index < 7 ? 'medium' : 'low',
    }));
  };

  const generateCompetitorAnalysis = async (): Promise<
    CompetitorAnalysis[]
  > => {
    // Mock competitor analysis
    return [
      {
        competitor: 'Main Competitor A',
        marketShare: 35,
        connectionOverlap: 15,
        advantages: ['Market leader', 'Strong brand'],
        weaknesses: ['Higher pricing', 'Less innovation'],
      },
      {
        competitor: 'Competitor B',
        marketShare: 20,
        connectionOverlap: 8,
        advantages: ['Lower pricing', 'Fast delivery'],
        weaknesses: ['Quality issues', 'Limited features'],
      },
    ];
  };

  const generateOpportunities = (): OpportunityInsight[] => {
    return [
      {
        type: 'deal',
        title: 'Enterprise Contract Opportunity',
        description:
          'Based on recent engagement patterns, there appears to be strong interest in enterprise solutions.',
        probability: 75,
        value: '$50K-100K',
        timeline: 'Q2 2024',
        nextAction: 'Schedule executive meeting',
      },
      {
        type: 'partnership',
        title: 'Strategic Partnership Potential',
        description:
          'Network analysis shows potential for mutually beneficial partnership.',
        probability: 60,
        value: 'Strategic',
        timeline: 'Q3 2024',
        nextAction: 'Prepare partnership proposal',
      },
    ];
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadAnalytics();
    setRefreshing(false);
  };

  const exportAnalytics = () => {
    const analyticsData = {
      companyName,
      metrics,
      timeline,
      competitors,
      opportunities,
      exportDate: new Date().toISOString(),
    };

    const dataStr = JSON.stringify(analyticsData, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = `${companyName}-analytics-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);
  };

  const getTrendIcon = (trend: 'up' | 'down' | 'stable') => {
    switch (trend) {
      case 'up':
        return <ArrowUpRight className="h-4 w-4 text-green-500" />;
      case 'down':
        return <ArrowDownRight className="h-4 w-4 text-red-500" />;
      default:
        return <Minus className="h-4 w-4 text-gray-500" />;
    }
  };

  const getActivityIcon = (type: InteractionTimeline['type']) => {
    switch (type) {
      case 'email':
        return <Mail className="h-4 w-4" />;
      case 'call':
        return <Phone className="h-4 w-4" />;
      case 'meeting':
        return <Calendar className="h-4 w-4" />;
      case 'note':
        return <MessageSquare className="h-4 w-4" />;
      default:
        return <Activity className="h-4 w-4" />;
    }
  };

  const getRiskColor = (level: 'low' | 'medium' | 'high') => {
    switch (level) {
      case 'low':
        return 'text-green-600 bg-green-100';
      case 'medium':
        return 'text-yellow-600 bg-yellow-100';
      case 'high':
        return 'text-red-600 bg-red-100';
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <Card key={i}>
              <CardContent className="p-6">
                <div className="animate-pulse space-y-2">
                  <div className="h-4 bg-gray-200 rounded w-3/4"></div>
                  <div className="h-8 bg-gray-200 rounded w-1/2"></div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (!metrics) return null;

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Select
            value={selectedTimeframe}
            onValueChange={(value) =>
              setSelectedTimeframe(
                value as 'week' | 'month' | 'quarter' | 'year'
              )
            }
          >
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="week">1 Week</SelectItem>
              <SelectItem value="month">1 Month</SelectItem>
              <SelectItem value="quarter">3 Months</SelectItem>
              <SelectItem value="year">1 Year</SelectItem>
            </SelectContent>
          </Select>

          <DateRangePicker />
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <RefreshCw
              className={cn('h-4 w-4 mr-2', refreshing && 'animate-spin')}
            />
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={exportAnalytics}>
            <Download className="h-4 w-4 mr-2" />
            Export
          </Button>
        </div>
      </div>

      {/* Key Metrics Overview */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">
                  Engagement Score
                </p>
                <div className="flex items-center gap-2">
                  <p className="text-2xl font-bold">
                    {metrics.engagement.score}
                  </p>
                  {getTrendIcon(metrics.engagement.trend)}
                </div>
                <p className="text-xs text-muted-foreground">
                  +{metrics.engagement.change}% from last period
                </p>
              </div>
              <Activity className="h-8 w-8 text-blue-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">
                  Network Reach
                </p>
                <p className="text-2xl font-bold">
                  {metrics.network.networkReach}
                </p>
                <p className="text-xs text-muted-foreground">
                  {metrics.network.strongConnections} strong connections
                </p>
              </div>
              <Network className="h-8 w-8 text-purple-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">
                  Opportunity Score
                </p>
                <p className="text-2xl font-bold">
                  {metrics.business.opportunityScore}
                </p>
                <Badge className={getRiskColor(metrics.business.riskLevel)}>
                  {metrics.business.riskLevel} risk
                </Badge>
              </div>
              <Target className="h-8 w-8 text-green-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">
                  Total Interactions
                </p>
                <p className="text-2xl font-bold">
                  {metrics.engagement.interactions}
                </p>
                <p className="text-xs text-muted-foreground">
                  Last:{' '}
                  {new Date(
                    metrics.engagement.lastContact
                  ).toLocaleDateString()}
                </p>
              </div>
              <BarChart3 className="h-8 w-8 text-orange-500" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Detailed Analytics Tabs */}
      <Tabs defaultValue="engagement" className="space-y-4">
        <TabsList>
          <TabsTrigger value="engagement">Engagement</TabsTrigger>
          <TabsTrigger value="network">Network</TabsTrigger>
          <TabsTrigger value="business">Business</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>

        <TabsContent value="engagement" className="space-y-4">
          <EngagementMetrics
            companyId={companyId}
            contacts={contacts}
            timeRange={selectedTimeframe}
            loading={loading}
          />
        </TabsContent>

        <TabsContent value="network" className="space-y-4">
          <NetworkAnalytics
            companyId={companyId}
            contacts={contacts}
            relationships={relationships}
            timeRange={selectedTimeframe}
            loading={loading}
          />
        </TabsContent>

        <TabsContent value="business" className="space-y-4">
          <BusinessMetrics />
        </TabsContent>

        <TabsContent value="activity" className="space-y-4">
          {/* Activity Timeline */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-5 w-5" />
                Recent Activity Timeline
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {timeline.map((item, index) => (
                  <div
                    key={index}
                    className="flex items-start gap-4 p-4 border rounded-lg"
                  >
                    <div className="flex-shrink-0 p-2 bg-gray-100 rounded-full">
                      {getActivityIcon(item.type)}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between mb-1">
                        <h4 className="font-medium">{item.description}</h4>
                        <Badge
                          variant="outline"
                          className={cn(
                            'text-xs',
                            item.priority === 'high'
                              ? 'border-red-200 text-red-700'
                              : item.priority === 'medium'
                                ? 'border-yellow-200 text-yellow-700'
                                : 'border-green-200 text-green-700'
                          )}
                        >
                          {item.priority}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground mb-1">
                        {item.contact && `Contact: ${item.contact}`}
                      </p>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">
                          {new Date(item.date).toLocaleDateString()}
                        </span>
                        {item.outcome && (
                          <Badge variant="outline" className="text-xs">
                            {item.outcome}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Opportunities */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Target className="h-5 w-5" />
                Opportunity Insights
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {opportunities.map((opportunity, index) => (
                  <div key={index} className="p-4 border rounded-lg">
                    <div className="flex items-start justify-between mb-2">
                      <h4 className="font-medium">{opportunity.title}</h4>
                      <Badge variant="outline" className="text-xs capitalize">
                        {opportunity.type}
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground mb-3">
                      {opportunity.description}
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                      <div>
                        <span className="font-medium">Probability:</span>{' '}
                        {opportunity.probability}%
                      </div>
                      <div>
                        <span className="font-medium">Value:</span>{' '}
                        {opportunity.value}
                      </div>
                      <div>
                        <span className="font-medium">Timeline:</span>{' '}
                        {opportunity.timeline}
                      </div>
                    </div>
                    <div className="mt-3 p-3 bg-gray-50 rounded">
                      <span className="font-medium text-sm">Next Action:</span>{' '}
                      {opportunity.nextAction}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default CompanyAnalyticsDashboard;
