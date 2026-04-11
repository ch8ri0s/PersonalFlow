// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Button,
  Badge,
  Separator,
  Progress,
  ScrollArea,
} from '../ui';
import {
  Calendar,
  Clock,
  Mail,
  Phone,
  Coffee,
  Users,
  MessageCircle,
  ArrowUpRight,
  Filter,
  Download,
} from 'lucide-react';
import { logger } from '../../utils/logger';
import { LoadingSpinner } from '../LoadingSpinner';
import { relationshipClient } from '../../ipc/clients';

/**
 * Interaction data from backend intelligence service
 */
interface InteractionEvent {
  id: string;
  type: 'email' | 'call' | 'meeting' | 'message' | 'social' | 'event' | 'note';
  title: string;
  description?: string;
  date: string;
  duration?: number; // in minutes
  participants: Array<{
    id: string;
    name: string;
    role?: string;
  }>;
  metadata?: {
    subject?: string;
    location?: string;
    outcome?: string;
    sentiment?: 'positive' | 'neutral' | 'negative';
    importance?: 'low' | 'medium' | 'high';
    tags?: string[];
  };
  relatedContacts?: string[];
  attachments?: Array<{
    name: string;
    type: string;
    url?: string;
  }>;
}

/**
 * Timeline data from backend
 */
interface TimelineData {
  interactions: InteractionEvent[];
  summary: {
    totalInteractions: number;
    timespan: {
      earliest: string;
      latest: string;
    };
    frequencyByType: Record<string, number>;
    averageGapDays: number;
    trendDirection: 'increasing' | 'decreasing' | 'stable';
  };
}

interface RelationshipTimelineComponentProps {
  contactId: string;
  startDate?: string; // ISO date string
  endDate?: string; // ISO date string
  interactionTypes?: string[]; // Filter by interaction types
  className?: string;
  height?: number;
  onInteractionClick?: (interaction: InteractionEvent) => void;
  onTimelineUpdate?: () => void;
}

export const RelationshipTimelineComponent: React.FC<
  RelationshipTimelineComponentProps
> = ({
  contactId,
  startDate,
  endDate,
  interactionTypes,
  className,
  height = 500,
  onInteractionClick,
  onTimelineUpdate: _onTimelineUpdate,
}) => {
  const [timelineData, setTimelineData] = useState<TimelineData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedTypes] = useState<string[]>(
    interactionTypes || ['email', 'call', 'meeting', 'message']
  );

  // Fetch timeline data from backend intelligence service
  const fetchTimelineData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      logger.info('Fetching interaction timeline', {
        contactId,
        startDate,
        endDate,
        interactionTypes: selectedTypes,
      });

      // Call the relationship intelligence IPC handler
      const result = (await relationshipClient.getInteractionTimeline({
        contactId,
        startDate,
        endDate,
        interactionTypes: selectedTypes,
      })) as any;

      if (result.success) {
        setTimelineData(result.data);
      } else {
        throw new Error(result.error || 'Failed to fetch timeline data');
      }
    } catch (err) {
      logger.error('Failed to fetch timeline data', { error: err });
      setError(err instanceof Error ? err.message : 'Unknown error occurred');
    } finally {
      setLoading(false);
    }
  }, [contactId, startDate, endDate, selectedTypes]);

  // Initial data load
  useEffect(() => {
    fetchTimelineData();
  }, [fetchTimelineData]);

  // Group interactions by date for timeline display
  const groupedInteractions = useMemo(() => {
    if (!timelineData) return {};

    const groups: Record<string, InteractionEvent[]> = {};

    timelineData.interactions.forEach((interaction) => {
      const date = new Date(interaction.date).toDateString();
      if (!groups[date]) {
        groups[date] = [];
      }
      groups[date].push(interaction);
    });

    // Sort groups by date (most recent first)
    return Object.keys(groups)
      .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())
      .reduce(
        (sorted, date) => {
          sorted[date] = groups[date].sort(
            (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
          );
          return sorted;
        },
        {} as Record<string, InteractionEvent[]>
      );
  }, [timelineData]);

  // Get icon for interaction type
  const getInteractionIcon = (type: string) => {
    switch (type) {
      case 'email':
        return <Mail className="h-4 w-4" />;
      case 'call':
        return <Phone className="h-4 w-4" />;
      case 'meeting':
        return <Coffee className="h-4 w-4" />;
      case 'message':
        return <MessageCircle className="h-4 w-4" />;
      case 'social':
        return <Users className="h-4 w-4" />;
      case 'event':
        return <Calendar className="h-4 w-4" />;
      default:
        return <Clock className="h-4 w-4" />;
    }
  };

  // Get color class for interaction type
  const getTypeColor = (type: string) => {
    switch (type) {
      case 'email':
        return 'bg-info-100 text-info-700';
      case 'call':
        return 'bg-success-100 text-success-800';
      case 'meeting':
        return 'bg-purple-100 text-purple-800';
      case 'message':
        return 'bg-warning-100 text-warning-800';
      case 'social':
        return 'bg-pink-100 text-pink-800';
      case 'event':
        return 'bg-indigo-100 text-indigo-800';
      default:
        return 'bg-gray-100 text-gray-600';
    }
  };

  // Get sentiment color
  const getSentimentColor = (sentiment?: string) => {
    switch (sentiment) {
      case 'positive':
        return 'text-success-600';
      case 'negative':
        return 'text-error-600';
      default:
        return 'text-gray-500';
    }
  };

  // Format relative time
  const getRelativeTime = (date: string) => {
    const now = new Date();
    const eventDate = new Date(date);
    const diffMs = now.getTime() - eventDate.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays} days ago`;
    if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`;
    if (diffDays < 365) return `${Math.floor(diffDays / 30)} months ago`;
    return `${Math.floor(diffDays / 365)} years ago`;
  };

  // Format duration
  const formatDuration = (minutes?: number) => {
    if (!minutes) return null;
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return `${hours}h ${remainingMinutes > 0 ? `${remainingMinutes}m` : ''}`;
  };

  if (loading) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5" />
            Interaction Timeline
          </CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-center h-64">
          <div className="text-center space-y-4">
            <LoadingSpinner size="md" centered={false} />
            <p className="text-sm text-muted-foreground">
              Loading interaction history...
            </p>
            <Progress value={50} className="w-48" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-error-600">
            <Clock className="h-5 w-5" />
            Timeline Error
          </CardTitle>
        </CardHeader>
        <CardContent className="text-center space-y-4">
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button onClick={fetchTimelineData} variant="outline">
            Retry Loading
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={className}>
      <CardHeader className="space-y-4">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5" />
            Interaction Timeline
          </CardTitle>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm">
              <Filter className="h-4 w-4 mr-2" />
              Filter
            </Button>
            <Button variant="outline" size="sm">
              <Download className="h-4 w-4 mr-2" />
              Export
            </Button>
          </div>
        </div>

        {/* Summary Stats */}
        {timelineData && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="text-center p-3 bg-muted/50 rounded-lg">
              <div className="text-2xl font-bold text-info-600">
                {timelineData.summary.totalInteractions}
              </div>
              <div className="text-sm text-muted-foreground">
                Total Interactions
              </div>
            </div>

            <div className="text-center p-3 bg-muted/50 rounded-lg">
              <div className="text-2xl font-bold text-purple-600">
                {timelineData.summary.averageGapDays}
              </div>
              <div className="text-sm text-muted-foreground">
                Avg Days Between
              </div>
            </div>

            <div className="text-center p-3 bg-muted/50 rounded-lg">
              <div
                className={`text-2xl font-bold ${
                  timelineData.summary.trendDirection === 'increasing'
                    ? 'text-success-600'
                    : timelineData.summary.trendDirection === 'decreasing'
                      ? 'text-error-600'
                      : 'text-gray-600'
                }`}
              >
                {timelineData.summary.trendDirection === 'increasing'
                  ? '↗'
                  : timelineData.summary.trendDirection === 'decreasing'
                    ? '↘'
                    : '→'}
              </div>
              <div className="text-sm text-muted-foreground">Trend</div>
            </div>

            <div className="text-center p-3 bg-muted/50 rounded-lg">
              <div className="text-2xl font-bold text-warning-600">
                {Object.keys(timelineData.summary.frequencyByType).length}
              </div>
              <div className="text-sm text-muted-foreground">
                Interaction Types
              </div>
            </div>
          </div>
        )}
      </CardHeader>

      <CardContent className="p-0">
        <ScrollArea className={`px-6 pb-6`} style={{ height: `${height}px` }}>
          {Object.keys(groupedInteractions).length === 0 ? (
            <div className="text-center py-12">
              <Clock className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-medium mb-2">
                No interactions found
              </h3>
              <p className="text-muted-foreground">
                Try adjusting your filters or date range to see more results.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {Object.entries(groupedInteractions).map(
                ([date, interactions]) => (
                  <div key={date} className="relative">
                    {/* Date Header */}
                    <div className="flex items-center gap-4 mb-4">
                      <Badge variant="outline" className="shrink-0">
                        {getRelativeTime(date)}
                      </Badge>
                      <div className="text-sm text-muted-foreground">
                        {new Date(date).toLocaleDateString('en-US', {
                          weekday: 'long',
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                        })}
                      </div>
                      <Separator className="flex-1" />
                    </div>

                    {/* Interactions for this date */}
                    <div className="space-y-4 ml-4">
                      {interactions.map((interaction, index) => (
                        <div
                          key={interaction.id}
                          className="relative flex gap-4 p-4 border rounded-lg hover:bg-muted/50 cursor-pointer transition-colors"
                          onClick={() => onInteractionClick?.(interaction)}
                        >
                          {/* Timeline line */}
                          {index < interactions.length - 1 && (
                            <div className="absolute left-6 top-12 bottom-0 w-px bg-border" />
                          )}

                          {/* Icon */}
                          <div
                            className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${getTypeColor(interaction.type)}`}
                          >
                            {getInteractionIcon(interaction.type)}
                          </div>

                          {/* Content */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between mb-2">
                              <div className="flex-1">
                                <h4 className="font-medium text-sm leading-tight">
                                  {interaction.title}
                                </h4>
                                {interaction.description && (
                                  <p className="text-sm text-muted-foreground mt-1 line-clamp-2">
                                    {interaction.description}
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-2 ml-4">
                                {interaction.metadata?.importance && (
                                  <Badge
                                    variant="secondary"
                                    className={
                                      interaction.metadata.importance === 'high'
                                        ? 'bg-error-100 text-error-700'
                                        : interaction.metadata.importance ===
                                            'medium'
                                          ? 'bg-warning-100 text-warning-800'
                                          : 'bg-success-100 text-success-800'
                                    }
                                  >
                                    {interaction.metadata.importance}
                                  </Badge>
                                )}
                                <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
                              </div>
                            </div>

                            {/* Metadata */}
                            <div className="flex items-center gap-4 text-xs text-muted-foreground">
                              <span>
                                {new Date(interaction.date).toLocaleTimeString(
                                  'en-US',
                                  {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  }
                                )}
                              </span>

                              {interaction.duration && (
                                <span>
                                  {formatDuration(interaction.duration)}
                                </span>
                              )}

                              {interaction.participants.length > 1 && (
                                <span>
                                  {interaction.participants.length} participants
                                </span>
                              )}

                              {interaction.metadata?.sentiment && (
                                <span
                                  className={getSentimentColor(
                                    interaction.metadata.sentiment
                                  )}
                                >
                                  {interaction.metadata.sentiment}
                                </span>
                              )}
                            </div>

                            {/* Tags */}
                            {interaction.metadata?.tags &&
                              interaction.metadata.tags.length > 0 && (
                                <div className="flex gap-1 mt-2">
                                  {interaction.metadata.tags
                                    .slice(0, 3)
                                    .map((tag) => (
                                      <Badge
                                        key={tag}
                                        variant="secondary"
                                        className="text-xs"
                                      >
                                        {tag}
                                      </Badge>
                                    ))}
                                  {interaction.metadata.tags.length > 3 && (
                                    <Badge
                                      variant="secondary"
                                      className="text-xs"
                                    >
                                      +{interaction.metadata.tags.length - 3}{' '}
                                      more
                                    </Badge>
                                  )}
                                </div>
                              )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
};

export default RelationshipTimelineComponent;
