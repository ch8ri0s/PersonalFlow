// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  TrendingUp,
  TrendingDown,
  Users,
  MessageSquare,
  Activity,
  Target,
  Zap,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui';
import { Badge } from '../ui';
import { Progress } from '../ui';
import { cn } from '../utils/cn';

interface EngagementMetric {
  name: string;
  value: number;
  change: number;
  trend: 'up' | 'down' | 'stable';
  category: 'interaction' | 'response' | 'frequency' | 'quality';
}

interface ContactEngagement {
  contactId: string;
  contactName: string;
  engagementScore: number;
  interactionCount: number;
  responseRate: number;
  averageResponseTime: number;
  lastInteraction: string;
  preferredChannel: string;
  sentimentTrend: 'positive' | 'neutral' | 'negative';
}

interface EngagementMetricsProps {
  companyId: string;
  contacts: any[];
  timeRange: 'week' | 'month' | 'quarter' | 'year';
  loading?: boolean;
}

export const calculateEngagementMetrics = (
  contacts: any[],
  _timeRange: string
): EngagementMetric[] => {
  // Mock calculation - in real implementation would analyze actual interaction data
  const baseMetrics = [
    {
      name: 'Overall Engagement Score',
      value: 75 + Math.random() * 20,
      change: (Math.random() - 0.5) * 20,
      category: 'interaction' as const,
    },
    {
      name: 'Active Contacts',
      value: Math.floor(contacts.length * (0.6 + Math.random() * 0.3)),
      change: (Math.random() - 0.5) * 30,
      category: 'frequency' as const,
    },
    {
      name: 'Response Rate',
      value: 65 + Math.random() * 30,
      change: (Math.random() - 0.5) * 15,
      category: 'response' as const,
    },
    {
      name: 'Conversation Quality',
      value: 80 + Math.random() * 15,
      change: (Math.random() - 0.5) * 10,
      category: 'quality' as const,
    },
    {
      name: 'Meeting Conversion',
      value: 25 + Math.random() * 20,
      change: (Math.random() - 0.5) * 25,
      category: 'interaction' as const,
    },
    {
      name: 'Follow-up Rate',
      value: 70 + Math.random() * 25,
      change: (Math.random() - 0.5) * 20,
      category: 'frequency' as const,
    },
  ];

  return baseMetrics.map((metric) => ({
    ...metric,
    trend: metric.change > 5 ? 'up' : metric.change < -5 ? 'down' : 'stable',
  }));
};

export const calculateContactEngagement = (
  contacts: any[]
): ContactEngagement[] => {
  return contacts
    .map((contact) => ({
      contactId: contact.id,
      contactName: `${contact.first_name} ${contact.last_name}`,
      engagementScore: Math.floor(Math.random() * 100),
      interactionCount: Math.floor(Math.random() * 50) + 5,
      responseRate: Math.floor(Math.random() * 100),
      averageResponseTime: Math.random() * 48,
      lastInteraction: new Date(
        Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000
      ).toISOString(),
      preferredChannel: ['email', 'phone', 'meeting'][
        Math.floor(Math.random() * 3)
      ],
      sentimentTrend: ['positive', 'neutral', 'negative'][
        Math.floor(Math.random() * 3)
      ] as 'positive' | 'neutral' | 'negative',
    }))
    .sort((a, b) => b.engagementScore - a.engagementScore);
};

const EngagementMetrics: React.FC<EngagementMetricsProps> = ({
  companyId: _companyId,
  contacts,
  timeRange,
  loading = false,
}) => {
  const metrics = calculateEngagementMetrics(contacts, timeRange);
  const contactEngagements = calculateContactEngagement(contacts);

  const getMetricIcon = (category: string) => {
    switch (category) {
      case 'interaction':
        return <MessageSquare className="h-5 w-5" />;
      case 'response':
        return <Target className="h-5 w-5" />;
      case 'frequency':
        return <Activity className="h-5 w-5" />;
      case 'quality':
        return <Zap className="h-5 w-5" />;
      default:
        return <Users className="h-5 w-5" />;
    }
  };

  const getTrendIcon = (trend: string) => {
    switch (trend) {
      case 'up':
        return <TrendingUp className="h-4 w-4 text-success-600" />;
      case 'down':
        return <TrendingDown className="h-4 w-4 text-error-500" />;
      default:
        return <div className="h-4 w-4 rounded-full bg-gray-400" />;
    }
  };

  const getTrendColor = (trend: string) => {
    switch (trend) {
      case 'up':
        return 'text-success-600';
      case 'down':
        return 'text-error-600';
      default:
        return 'text-gray-600';
    }
  };

  const getSentimentColor = (sentiment: string) => {
    switch (sentiment) {
      case 'positive':
        return 'bg-success-100 text-success-800';
      case 'negative':
        return 'bg-error-100 text-error-700';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getEngagementColor = (score: number) => {
    if (score >= 80) return 'text-success-600';
    if (score >= 60) return 'text-warning-600';
    return 'text-error-600';
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Engagement Metrics</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[...Array(6)].map((_, i) => (
                <div key={`skeleton-${i}`} className="animate-pulse">
                  <div className="h-4 bg-gray-200 rounded w-1/2 mb-2"></div>
                  <div className="h-8 bg-gray-200 rounded w-3/4 mb-1"></div>
                  <div className="h-3 bg-gray-200 rounded w-full"></div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Overview Metrics */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-5 w-5" />
            Engagement Overview - {timeRange}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {metrics.map((metric) => (
              <div key={metric.name} className="p-4 border rounded-lg">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    {getMetricIcon(metric.category)}
                    <span className="text-sm font-medium">{metric.name}</span>
                  </div>
                  {getTrendIcon(metric.trend)}
                </div>

                <div className="space-y-2">
                  <div className="text-2xl font-bold">
                    {metric.category === 'frequency'
                      ? Math.round(metric.value)
                      : `${Math.round(metric.value)}%`}
                  </div>

                  <div
                    className={cn(
                      'text-sm flex items-center gap-1',
                      getTrendColor(metric.trend)
                    )}
                  >
                    <span>
                      {metric.change > 0 ? '+' : ''}
                      {Math.round(metric.change)}%
                    </span>
                    <span className="text-muted-foreground">
                      vs last {timeRange}
                    </span>
                  </div>

                  {metric.category !== 'frequency' && (
                    <Progress
                      value={Math.min(metric.value, 100)}
                      className="h-2"
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Top Engaged Contacts */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Most Engaged Contacts
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {contactEngagements.slice(0, 10).map((contact, index) => (
              <div
                key={contact.contactId}
                className="flex items-center justify-between p-4 border rounded-lg"
              >
                <div className="flex items-center gap-4">
                  <div className="h-10 w-10 rounded-full bg-gray-200 flex items-center justify-center">
                    <span className="text-sm font-medium">{index + 1}</span>
                  </div>
                  <div>
                    <h4 className="font-medium">{contact.contactName}</h4>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-sm text-muted-foreground">
                        {contact.interactionCount} interactions
                      </span>
                      <Badge variant="outline" className="text-xs">
                        {contact.preferredChannel}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-xs',
                          getSentimentColor(contact.sentimentTrend)
                        )}
                      >
                        {contact.sentimentTrend}
                      </Badge>
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div
                    className={cn(
                      'text-lg font-bold',
                      getEngagementColor(contact.engagementScore)
                    )}
                  >
                    {contact.engagementScore}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {contact.responseRate}% response rate
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Last:{' '}
                    {new Date(contact.lastInteraction).toLocaleDateString()}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Engagement Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Engagement by Category</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {metrics
                .reduce(
                  (acc, metric) => {
                    const category = acc.find(
                      (c) => c.category === metric.category
                    );
                    if (category) {
                      category.metrics.push(metric);
                    } else {
                      acc.push({
                        category: metric.category,
                        metrics: [metric],
                      });
                    }
                    return acc;
                  },
                  [] as { category: string; metrics: EngagementMetric[] }[]
                )
                .map((group) => (
                  <div key={group.category} className="space-y-2">
                    <h4 className="font-medium capitalize flex items-center gap-2">
                      {getMetricIcon(group.category)}
                      {group.category}
                    </h4>
                    {group.metrics.map((metric) => (
                      <div
                        key={metric.name}
                        className="flex items-center justify-between text-sm pl-7"
                      >
                        <span>{metric.name}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-medium">
                            {group.category === 'frequency'
                              ? Math.round(metric.value)
                              : `${Math.round(metric.value)}%`}
                          </span>
                          {getTrendIcon(metric.trend)}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Engagement Distribution</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {[
                {
                  label: 'High Engagement (80-100)',
                  count: contactEngagements.filter(
                    (c) => c.engagementScore >= 80
                  ).length,
                  color: 'bg-success-600',
                },
                {
                  label: 'Medium Engagement (60-79)',
                  count: contactEngagements.filter(
                    (c) => c.engagementScore >= 60 && c.engagementScore < 80
                  ).length,
                  color: 'bg-warning-600',
                },
                {
                  label: 'Low Engagement (40-59)',
                  count: contactEngagements.filter(
                    (c) => c.engagementScore >= 40 && c.engagementScore < 60
                  ).length,
                  color: 'bg-orange-500',
                },
                {
                  label: 'Very Low Engagement (0-39)',
                  count: contactEngagements.filter(
                    (c) => c.engagementScore < 40
                  ).length,
                  color: 'bg-error-500',
                },
              ].map((segment) => (
                <div key={segment.label} className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span>{segment.label}</span>
                    <span className="font-medium">
                      {segment.count} contacts
                    </span>
                  </div>
                  <Progress
                    value={(segment.count / contactEngagements.length) * 100}
                    className="h-2"
                  />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default EngagementMetrics;
