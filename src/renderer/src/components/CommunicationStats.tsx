import React from 'react';
import { BarChart3, TrendingUp, TrendingDown, Activity, Zap, Clock } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Progress } from './ui/progress';
import { cn } from "../utils/cn";

interface CommunicationEvent {
  id: string;
  type: 'email' | 'call' | 'meeting' | 'message' | 'video_call' | 'note';
  direction: 'inbound' | 'outbound';
  contactId?: string;
  contactName: string;
  contactEmail?: string;
  subject?: string;
  content?: string;
  timestamp: string;
  duration?: number;
  status: 'sent' | 'received' | 'scheduled' | 'completed' | 'missed' | 'cancelled';
  priority: 'high' | 'medium' | 'low';
  tags: string[];
  sentiment?: 'positive' | 'neutral' | 'negative';
  response_required: boolean;
  response_deadline?: string;
  follow_up_scheduled?: boolean;
  attachments?: string[];
  meeting_outcome?: string;
  next_action?: string;
  metadata: Record<string, any>;
}

interface CommunicationStatsSummary {
  totalEvents: number;
  byType: Record<string, number>;
  byDirection: Record<string, number>;
  responseRate: number;
  averageResponseTime: number;
  sentimentDistribution: Record<string, number>;
  recentTrends: {
    period: string;
    change: number;
    direction: 'up' | 'down' | 'stable';
  };
}

interface CommunicationStatsProps {
  events: CommunicationEvent[];
  loading?: boolean;
}

export const calculateCommunicationStats = (events: CommunicationEvent[]): CommunicationStatsSummary => {
  if (events.length === 0) {
    return {
      totalEvents: 0,
      byType: {},
      byDirection: {},
      responseRate: 0,
      averageResponseTime: 0,
      sentimentDistribution: {},
      recentTrends: {
        period: '7d',
        change: 0,
        direction: 'stable'
      }
    };
  }

  // Count by type
  const byType = events.reduce((acc, event) => {
    acc[event.type] = (acc[event.type] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  // Count by direction
  const byDirection = events.reduce((acc, event) => {
    acc[event.direction] = (acc[event.direction] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  // Calculate response rate
  const outboundEvents = events.filter(e => e.direction === 'outbound');
  const responsesReceived = events.filter(e => 
    e.direction === 'inbound' && 
    e.status === 'received'
  );
  const responseRate = outboundEvents.length > 0 ? 
    (responsesReceived.length / outboundEvents.length) * 100 : 0;

  // Calculate average response time
  let totalResponseTime = 0;
  let responseCount = 0;
  
  for (let i = 0; i < events.length - 1; i++) {
    const currentEvent = events[i];
    const nextEvent = events[i + 1];
    
    if (currentEvent.direction === 'outbound' && nextEvent.direction === 'inbound') {
      const responseTime = new Date(nextEvent.timestamp).getTime() - 
                          new Date(currentEvent.timestamp).getTime();
      totalResponseTime += responseTime;
      responseCount++;
    }
  }
  
  const averageResponseTime = responseCount > 0 ? 
    totalResponseTime / responseCount / (1000 * 60 * 60) : 0; // Convert to hours

  // Sentiment distribution
  const sentimentDistribution = events.reduce((acc, event) => {
    if (event.sentiment) {
      acc[event.sentiment] = (acc[event.sentiment] || 0) + 1;
    }
    return acc;
  }, {} as Record<string, number>);

  // Recent trends (last 7 days vs previous 7 days)
  const now = new Date();
  const last7Days = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const previous7Days = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

  const recentEvents = events.filter(e => new Date(e.timestamp) >= last7Days);
  const previousEvents = events.filter(e => 
    new Date(e.timestamp) >= previous7Days && new Date(e.timestamp) < last7Days
  );

  const change = previousEvents.length > 0 ? 
    ((recentEvents.length - previousEvents.length) / previousEvents.length) * 100 : 0;

  const direction = change > 5 ? 'up' : change < -5 ? 'down' : 'stable';

  return {
    totalEvents: events.length,
    byType,
    byDirection,
    responseRate: Math.round(responseRate),
    averageResponseTime: Math.round(averageResponseTime * 10) / 10,
    sentimentDistribution,
    recentTrends: {
      period: '7d',
      change: Math.round(Math.abs(change)),
      direction
    }
  };
};

const CommunicationStats: React.FC<CommunicationStatsProps> = ({ 
  events, 
  loading = false 
}) => {
  const stats = calculateCommunicationStats(events);

  const getTrendIcon = (direction: 'up' | 'down' | 'stable') => {
    switch (direction) {
      case 'up':
        return <TrendingUp className="h-4 w-4 text-green-500" />;
      case 'down':
        return <TrendingDown className="h-4 w-4 text-red-500" />;
      default:
        return <Activity className="h-4 w-4 text-gray-500" />;
    }
  };

  const getSentimentColor = (sentiment: string) => {
    switch (sentiment) {
      case 'positive':
        return 'bg-green-100 text-green-800 border-green-200';
      case 'negative':
        return 'bg-red-100 text-red-800 border-red-200';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {[...Array(4)].map((_, i) => (
          <Card key={i} className="animate-pulse">
            <CardHeader className="pb-2">
              <div className="h-4 bg-gray-200 rounded w-24"></div>
            </CardHeader>
            <CardContent>
              <div className="h-8 bg-gray-200 rounded w-16 mb-2"></div>
              <div className="h-3 bg-gray-200 rounded w-20"></div>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Overview Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Events</CardTitle>
            <BarChart3 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalEvents}</div>
            <div className="flex items-center text-xs text-muted-foreground">
              {getTrendIcon(stats.recentTrends.direction)}
              <span className="ml-1">
                {stats.recentTrends.change}% vs last week
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Response Rate</CardTitle>
            <Zap className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.responseRate}%</div>
            <Progress value={stats.responseRate} className="mt-2" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Avg Response Time</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.averageResponseTime}h</div>
            <p className="text-xs text-muted-foreground">
              Industry avg: 24h
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Communication Mix</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {Object.entries(stats.byType).map(([type, count]) => (
                <div key={type} className="flex justify-between text-sm">
                  <span className="capitalize">{type}</span>
                  <span>{count}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Sentiment Analysis */}
      {Object.keys(stats.sentimentDistribution).length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Sentiment Analysis</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {Object.entries(stats.sentimentDistribution).map(([sentiment, count]) => (
                <Badge
                  key={sentiment}
                  variant="outline"
                  className={cn("capitalize", getSentimentColor(sentiment))}
                >
                  {sentiment}: {count}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default CommunicationStats; 