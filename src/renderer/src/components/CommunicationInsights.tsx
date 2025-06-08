import React from 'react';
import { AlertCircle, CheckCircle, TrendingUp, Target, Lightbulb, Clock } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { cn } from "../utils/Cn";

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

interface CommunicationStats {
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

interface CommunicationInsight {
  type: 'opportunity' | 'warning' | 'trend' | 'recommendation';
  title: string;
  description: string;
  confidence: number;
  impact: 'high' | 'medium' | 'low';
  actionable: boolean;
  suggestedActions: string[];
  relatedEvents: string[];
}

interface CommunicationInsightsProps {
  events: CommunicationEvent[];
  stats: CommunicationStats;
  loading?: boolean;
  onActionClick?: (action: string, insight: CommunicationInsight) => void;
}

export const generateCommunicationInsights = (
  events: CommunicationEvent[], 
  stats: CommunicationStats
): CommunicationInsight[] => {
  const insights: CommunicationInsight[] = [];

  // Response time insight
  if (stats.averageResponseTime > 48) {
    insights.push({
      type: 'warning',
      title: 'Slow Response Times',
      description: `Average response time of ${stats.averageResponseTime}h is above industry standard (24h). This may impact relationship quality.`,
      confidence: 85,
      impact: 'high',
      actionable: true,
      suggestedActions: [
        'Set up automated response acknowledgments',
        'Schedule dedicated time for email responses',
        'Consider delegating routine communications'
      ],
      relatedEvents: events
        .filter(e => e.response_required)
        .slice(0, 5)
        .map(e => e.id)
    });
  } else if (stats.averageResponseTime < 6) {
    insights.push({
      type: 'opportunity',
      title: 'Excellent Response Times',
      description: `Your ${stats.averageResponseTime}h average response time is excellent. This is a competitive advantage.`,
      confidence: 90,
      impact: 'medium',
      actionable: true,
      suggestedActions: [
        'Highlight responsiveness in proposals',
        'Use this as a selling point with prospects',
        'Maintain current communication practices'
      ],
      relatedEvents: []
    });
  }

  // Response rate insight
  if (stats.responseRate < 30) {
    insights.push({
      type: 'warning',
      title: 'Low Response Rate',
      description: `Only ${stats.responseRate}% of your outreach receives responses. This suggests room for improvement in communication strategy.`,
      confidence: 80,
      impact: 'high',
      actionable: true,
      suggestedActions: [
        'Personalize outreach messages more',
        'Review timing of communications',
        'A/B test different subject lines',
        'Follow up strategically'
      ],
      relatedEvents: events
        .filter(e => e.direction === 'outbound')
        .slice(0, 10)
        .map(e => e.id)
    });
  }

  // Communication frequency trends
  if (stats.recentTrends.direction === 'down' && stats.recentTrends.change > 20) {
    insights.push({
      type: 'warning',
      title: 'Declining Communication Frequency',
      description: `Communication has decreased by ${stats.recentTrends.change}% in the last week. This could indicate disengagement.`,
      confidence: 75,
      impact: 'medium',
      actionable: true,
      suggestedActions: [
        'Reach out to key contacts',
        'Schedule regular check-ins',
        'Share valuable content to re-engage'
      ],
      relatedEvents: []
    });
  }

  // Sentiment analysis insights
  const totalSentimentEvents = Object.values(stats.sentimentDistribution).reduce((a, b) => a + b, 0);
  if (totalSentimentEvents > 0) {
    const negativePercent = (stats.sentimentDistribution.negative || 0) / totalSentimentEvents * 100;
    const positivePercent = (stats.sentimentDistribution.positive || 0) / totalSentimentEvents * 100;

    if (negativePercent > 30) {
      insights.push({
        type: 'warning',
        title: 'High Negative Sentiment',
        description: `${Math.round(negativePercent)}% of communications have negative sentiment. This requires immediate attention.`,
        confidence: 85,
        impact: 'high',
        actionable: true,
        suggestedActions: [
          'Schedule face-to-face meetings',
          'Address concerns proactively',
          'Improve communication tone',
          'Seek feedback on issues'
        ],
        relatedEvents: events
          .filter(e => e.sentiment === 'negative')
          .slice(0, 5)
          .map(e => e.id)
      });
    } else if (positivePercent > 70) {
      insights.push({
        type: 'opportunity',
        title: 'Strong Positive Sentiment',
        description: `${Math.round(positivePercent)}% of communications have positive sentiment. Great relationship health!`,
        confidence: 90,
        impact: 'medium',
        actionable: true,
        suggestedActions: [
          'Leverage positive relationships for referrals',
          'Ask for testimonials',
          'Introduce complementary contacts'
        ],
        relatedEvents: []
      });
    }
  }

  // Pending responses insight
  const pendingResponses = events.filter(e => 
    e.response_required && 
    e.response_deadline && 
    new Date(e.response_deadline) < new Date()
  );

  if (pendingResponses.length > 0) {
    insights.push({
      type: 'warning',
      title: 'Overdue Responses',
      description: `${pendingResponses.length} communications require responses past their deadline.`,
      confidence: 100,
      impact: 'high',
      actionable: true,
      suggestedActions: [
        'Prioritize overdue responses',
        'Send follow-up reminders',
        'Apologize for delays where appropriate'
      ],
      relatedEvents: pendingResponses.map(e => e.id)
    });
  }

  // Communication channel optimization
  const emailEvents = stats.byType.email || 0;
  const totalEvents = stats.totalEvents;
  
  if (emailEvents / totalEvents > 0.8) {
    insights.push({
      type: 'recommendation',
      title: 'Diversify Communication Channels',
      description: `${Math.round(emailEvents / totalEvents * 100)}% of communications are emails. Consider diversifying channels for better engagement.`,
      confidence: 70,
      impact: 'medium',
      actionable: true,
      suggestedActions: [
        'Schedule more phone calls',
        'Arrange in-person meetings',
        'Use video calls for important discussions',
        'Try messaging platforms'
      ],
      relatedEvents: []
    });
  }

  // Follow-up opportunities
  const missedFollowUps = events.filter(e => 
    e.follow_up_scheduled === false && 
    e.direction === 'outbound' &&
    new Date(e.timestamp) < new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) // 7 days old
  );

  if (missedFollowUps.length > 3) {
    insights.push({
      type: 'opportunity',
      title: 'Follow-up Opportunities',
      description: `${missedFollowUps.length} communications from last week don't have scheduled follow-ups.`,
      confidence: 75,
      impact: 'medium',
      actionable: true,
      suggestedActions: [
        'Schedule follow-up meetings',
        'Send check-in emails',
        'Set reminders for future contact'
      ],
      relatedEvents: missedFollowUps.slice(0, 5).map(e => e.id)
    });
  }

  return insights.sort((a, b) => {
    // Sort by impact and confidence
    const impactScore = (impact: string) => impact === 'high' ? 3 : impact === 'medium' ? 2 : 1;
    const aScore = impactScore(a.impact) * a.confidence;
    const bScore = impactScore(b.impact) * b.confidence;
    return bScore - aScore;
  });
};

const CommunicationInsights: React.FC<CommunicationInsightsProps> = ({ 
  events, 
  stats, 
  loading = false,
  onActionClick 
}) => {
  const insights = generateCommunicationInsights(events, stats);

  const getInsightIcon = (type: CommunicationInsight['type']) => {
    switch (type) {
      case 'opportunity':
        return <TrendingUp className="h-5 w-5 text-green-500" />;
      case 'warning':
        return <AlertCircle className="h-5 w-5 text-red-500" />;
      case 'trend':
        return <Target className="h-5 w-5 text-blue-500" />;
      case 'recommendation':
        return <Lightbulb className="h-5 w-5 text-yellow-500" />;
      default:
        return <CheckCircle className="h-5 w-5 text-gray-500" />;
    }
  };

  const getImpactColor = (impact: string) => {
    switch (impact) {
      case 'high':
        return 'bg-red-100 text-red-800 border-red-200';
      case 'medium':
        return 'bg-yellow-100 text-yellow-800 border-yellow-200';
      case 'low':
        return 'bg-green-100 text-green-800 border-green-200';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lightbulb className="h-5 w-5" />
            Communication Insights
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="animate-pulse">
                <div className="h-4 bg-gray-200 rounded w-3/4 mb-2"></div>
                <div className="h-3 bg-gray-200 rounded w-full mb-1"></div>
                <div className="h-3 bg-gray-200 rounded w-2/3"></div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (insights.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lightbulb className="h-5 w-5" />
            Communication Insights
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8 text-muted-foreground">
            <CheckCircle className="h-12 w-12 mx-auto mb-4 text-green-500" />
            <p>All communication metrics look good!</p>
            <p className="text-sm">Keep up the excellent work.</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lightbulb className="h-5 w-5" />
          Communication Insights
          <Badge variant="outline" className="ml-auto">
            {insights.length} insights
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {insights.map((insight, index) => (
            <div
              key={index}
              className="border rounded-lg p-4 space-y-3"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-start gap-3">
                  {getInsightIcon(insight.type)}
                  <div className="space-y-1">
                    <h4 className="font-medium">{insight.title}</h4>
                    <p className="text-sm text-muted-foreground">
                      {insight.description}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className={cn("text-xs", getImpactColor(insight.impact))}
                  >
                    {insight.impact} impact
                  </Badge>
                  <Badge variant="outline" className="text-xs">
                    {insight.confidence}% confidence
                  </Badge>
                </div>
              </div>

              {insight.actionable && insight.suggestedActions.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Suggested Actions:</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {insight.suggestedActions.map((action, actionIndex) => (
                      <Button
                        key={actionIndex}
                        variant="outline"
                        size="sm"
                        className="justify-start text-left h-auto p-2"
                        onClick={() => onActionClick?.(action, insight)}
                      >
                        <span className="text-xs">{action}</span>
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              {insight.relatedEvents.length > 0 && (
                <div className="text-xs text-muted-foreground">
                  <Clock className="h-3 w-3 inline mr-1" />
                  Related to {insight.relatedEvents.length} recent communications
                </div>
              )}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};

export default CommunicationInsights; 