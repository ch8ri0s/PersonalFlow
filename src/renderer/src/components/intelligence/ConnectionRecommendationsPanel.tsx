// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect, useState, useCallback } from 'react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Button,
  Badge,
  Avatar,
  AvatarFallback,
  Progress,
  ScrollArea,
} from '../ui';
import {
  Users,
  Star,
  Link,
  Building,
  Mail,
  MessageCircle,
  Calendar,
  CheckCircle,
  X,
  RefreshCw,
  Lightbulb,
  Phone,
} from 'lucide-react';
import { logger } from '../../utils/logger';
import { LoadingSpinner } from '../LoadingSpinner';

/**
 * Connection recommendation from backend intelligence service
 */
interface ConnectionRecommendation {
  id: string;
  contact: {
    id: string;
    name: string;
    title?: string;
    company?: string;
    email?: string;
    avatar_url?: string;
    industry?: string;
  };
  recommendation_type:
    | 'mutual_connections'
    | 'similar_industry'
    | 'complementary_skills'
    | 'geographic_proximity'
    | 'shared_interests';
  confidence_score: number; // 0-1 scale
  reasoning: {
    primary_reason: string;
    supporting_factors: string[];
    mutual_connections?: Array<{
      id: string;
      name: string;
    }>;
    shared_attributes?: string[];
    potential_value: string;
  };
  engagement_suggestions: Array<{
    type: 'email' | 'linkedin' | 'introduction' | 'event' | 'meeting';
    title: string;
    description: string;
    effort_level: 'low' | 'medium' | 'high';
  }>;
  priority: 'high' | 'medium' | 'low';
  status?: 'new' | 'viewed' | 'contacted' | 'connected' | 'dismissed';
}

/**
 * Engagement suggestion data
 */
interface EngagementSuggestion {
  id: string;
  contact_id: string;
  contact_name: string;
  suggestion_type:
    | 'follow_up'
    | 'reconnect'
    | 'introduction'
    | 'event_invite'
    | 'content_share';
  urgency: 'high' | 'medium' | 'low';
  title: string;
  description: string;
  context: {
    last_interaction?: string;
    days_since_contact?: number;
    trigger_event?: string;
    relevant_content?: string;
  };
  recommended_actions: Array<{
    action: string;
    channel: 'email' | 'phone' | 'linkedin' | 'meeting';
    template?: string;
  }>;
}

interface ConnectionRecommendationsPanelProps {
  contactId?: string; // If provided, show recommendations for this specific contact
  limit?: number;
  showEngagementSuggestions?: boolean;
  className?: string;
  onContactSelect?: (contactId: string) => void;
  onRecommendationAction?: (
    recommendationId: string,
    action: 'contact' | 'dismiss' | 'connect'
  ) => void;
}

export const ConnectionRecommendationsPanel: React.FC<
  ConnectionRecommendationsPanelProps
> = ({
  contactId,
  limit = 10,
  showEngagementSuggestions = true,
  className,
  onContactSelect,
  onRecommendationAction,
}) => {
  const [recommendations, setRecommendations] = useState<
    ConnectionRecommendation[]
  >([]);
  const [engagementSuggestions, setEngagementSuggestions] = useState<
    EngagementSuggestion[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'recommendations' | 'engagement'>(
    'recommendations'
  );

  // Fetch recommendations and engagement suggestions
  const fetchRecommendations = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      logger.info('Fetching connection recommendations', { contactId, limit });

      // Get connection recommendations
      const recommendationsResult = await window.kg.invoke(
        'relationship:getConnectionRecommendations',
        {
          contactId: contactId || '',
          limit,
          criteria: 'mutual_connections', // Could be made configurable
        }
      );

      if (recommendationsResult.success) {
        setRecommendations(recommendationsResult.data);
      } else {
        logger.warn(
          'Failed to fetch recommendations',
          recommendationsResult.error
        );
      }

      // Get engagement suggestions if enabled
      if (showEngagementSuggestions) {
        const engagementResult = await window.kg.invoke(
          'relationship:getEngagementSuggestions',
          {
            limit: limit / 2,
            urgency: 'medium',
          }
        );

        if (engagementResult.success) {
          setEngagementSuggestions(engagementResult.data);
        }
      }
    } catch (err) {
      logger.error('Failed to fetch recommendations', { error: err });
      setError(err instanceof Error ? err.message : 'Unknown error occurred');
    } finally {
      setLoading(false);
    }
  }, [contactId, limit, showEngagementSuggestions]);

  // Initial data load
  useEffect(() => {
    fetchRecommendations();
  }, [fetchRecommendations]);

  // Handle recommendation action
  const handleRecommendationAction = async (
    recommendationId: string,
    action: 'contact' | 'dismiss' | 'connect'
  ) => {
    try {
      logger.info('Handling recommendation action', {
        recommendationId,
        action,
      });

      // Update recommendation status locally
      setRecommendations((prev) =>
        prev.map((rec) =>
          rec.id === recommendationId
            ? {
                ...rec,
                status:
                  action === 'contact'
                    ? 'contacted'
                    : action === 'connect'
                      ? 'connected'
                      : 'dismissed',
              }
            : rec
        )
      );

      // Call backend to update status (if such an endpoint exists)
      await window.kg.invoke('relationship:updateRecommendationStatus', {
        recommendationId,
        status: action,
        timestamp: new Date().toISOString(),
      });

      if (onRecommendationAction) {
        onRecommendationAction(recommendationId, action);
      }
    } catch (err) {
      logger.error('Failed to handle recommendation action', { error: err });
    }
  };

  // Get confidence color
  const getConfidenceColor = (score: number) => {
    if (score >= 0.8) return 'text-success-600 bg-success-100';
    if (score >= 0.6) return 'text-info-600 bg-info-100';
    if (score >= 0.4) return 'text-warning-600 bg-warning-100';
    return 'text-gray-600 bg-gray-100';
  };

  // Get priority color
  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'high':
        return 'bg-error-100 text-error-700';
      case 'medium':
        return 'bg-warning-100 text-warning-800';
      case 'low':
        return 'bg-success-100 text-success-800';
      default:
        return 'bg-gray-100 text-gray-600';
    }
  };

  // Get urgency color for engagement suggestions
  const getUrgencyColor = (urgency: string) => {
    switch (urgency) {
      case 'high':
        return 'text-error-600';
      case 'medium':
        return 'text-warning-600';
      case 'low':
        return 'text-success-600';
      default:
        return 'text-gray-600';
    }
  };

  // Get recommendation type icon
  const getRecommendationIcon = (type: string) => {
    switch (type) {
      case 'mutual_connections':
        return <Users className="h-4 w-4" />;
      case 'similar_industry':
        return <Building className="h-4 w-4" />;
      case 'complementary_skills':
        return <Star className="h-4 w-4" />;
      default:
        return <Link className="h-4 w-4" />;
    }
  };

  if (loading) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lightbulb className="h-5 w-5" />
            Smart Recommendations
          </CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-center h-64">
          <div className="text-center space-y-4">
            <LoadingSpinner size="md" centered={false} />
            <p className="text-sm text-muted-foreground">
              Analyzing your network for recommendations...
            </p>
            <Progress value={66} className="w-48" />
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
            <Lightbulb className="h-5 w-5" />
            Recommendations Error
          </CardTitle>
        </CardHeader>
        <CardContent className="text-center space-y-4">
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button onClick={fetchRecommendations} variant="outline">
            <RefreshCw className="h-4 w-4 mr-2" />
            Retry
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
            <Lightbulb className="h-5 w-5" />
            Smart Recommendations
          </CardTitle>
          <Button onClick={fetchRecommendations} variant="outline" size="sm">
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
        </div>

        {/* Tab Navigation */}
        {showEngagementSuggestions && (
          <div className="flex space-x-1 bg-muted p-1 rounded-lg">
            <Button
              variant={activeTab === 'recommendations' ? 'default' : 'ghost'}
              size="sm"
              className="flex-1"
              onClick={() => setActiveTab('recommendations')}
            >
              <Users className="h-4 w-4 mr-2" />
              New Connections ({recommendations.length})
            </Button>
            <Button
              variant={activeTab === 'engagement' ? 'default' : 'ghost'}
              size="sm"
              className="flex-1"
              onClick={() => setActiveTab('engagement')}
            >
              <MessageCircle className="h-4 w-4 mr-2" />
              Follow Ups ({engagementSuggestions.length})
            </Button>
          </div>
        )}
      </CardHeader>

      <CardContent className="p-0">
        <ScrollArea className="h-96 px-6 pb-6">
          {activeTab === 'recommendations' ? (
            <div className="space-y-4">
              {recommendations.length === 0 ? (
                <div className="text-center py-8">
                  <Users className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                  <h3 className="text-lg font-medium mb-2">
                    No recommendations available
                  </h3>
                  <p className="text-muted-foreground text-sm">
                    We'll analyze your network and suggest new connections soon.
                  </p>
                </div>
              ) : (
                recommendations.map((recommendation) => (
                  <div
                    key={recommendation.id}
                    className="border rounded-lg p-4 space-y-4 hover:bg-muted/50 transition-colors"
                  >
                    {/* Contact Info Header */}
                    <div className="flex items-start gap-4">
                      <Avatar className="h-12 w-12">
                        <AvatarFallback>
                          {recommendation.contact.name
                            .split(' ')
                            .map((n) => n[0])
                            .join('')
                            .slice(0, 2)}
                        </AvatarFallback>
                      </Avatar>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <h4
                            className="font-medium text-sm cursor-pointer hover:text-primary"
                            onClick={() =>
                              onContactSelect?.(recommendation.contact.id)
                            }
                          >
                            {recommendation.contact.name}
                          </h4>
                          <Badge
                            className={getPriorityColor(
                              recommendation.priority
                            )}
                          >
                            {recommendation.priority}
                          </Badge>
                        </div>

                        {recommendation.contact.title && (
                          <p className="text-sm text-muted-foreground">
                            {recommendation.contact.title}
                            {recommendation.contact.company &&
                              ` at ${recommendation.contact.company}`}
                          </p>
                        )}

                        {recommendation.contact.industry && (
                          <p className="text-xs text-muted-foreground mt-1">
                            {recommendation.contact.industry}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <div
                          className={`px-2 py-1 rounded-full text-xs font-medium ${getConfidenceColor(recommendation.confidence_score)}`}
                        >
                          {(recommendation.confidence_score * 100).toFixed(0)}%
                          match
                        </div>
                        {getRecommendationIcon(
                          recommendation.recommendation_type
                        )}
                      </div>
                    </div>

                    {/* Reasoning */}
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <div className="text-sm font-medium">Why connect:</div>
                        <div className="text-sm text-muted-foreground">
                          {recommendation.reasoning.primary_reason}
                        </div>
                      </div>

                      {recommendation.reasoning.mutual_connections &&
                        recommendation.reasoning.mutual_connections.length >
                          0 && (
                          <div className="flex items-center gap-2">
                            <span className="text-sm text-muted-foreground">
                              Mutual connections:
                            </span>
                            <div className="flex gap-1">
                              {recommendation.reasoning.mutual_connections
                                .slice(0, 3)
                                .map((connection) => (
                                  <Badge
                                    key={connection.id}
                                    variant="outline"
                                    className="text-xs"
                                  >
                                    {connection.name}
                                  </Badge>
                                ))}
                              {recommendation.reasoning.mutual_connections
                                .length > 3 && (
                                <Badge variant="outline" className="text-xs">
                                  +
                                  {recommendation.reasoning.mutual_connections
                                    .length - 3}{' '}
                                  more
                                </Badge>
                              )}
                            </div>
                          </div>
                        )}

                      {recommendation.reasoning.potential_value && (
                        <div className="text-sm text-info-600 bg-info-50 p-2 rounded">
                          💡 {recommendation.reasoning.potential_value}
                        </div>
                      )}
                    </div>

                    {/* Engagement Suggestions */}
                    {recommendation.engagement_suggestions.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-sm font-medium">
                          How to connect:
                        </div>
                        <div className="grid grid-cols-1 gap-2">
                          {recommendation.engagement_suggestions
                            .slice(0, 2)
                            .map((suggestion, index) => (
                              <div
                                key={index}
                                className="flex items-center gap-3 text-sm p-2 bg-muted/50 rounded"
                              >
                                {suggestion.type === 'email' && (
                                  <Mail className="h-4 w-4 text-info-600" />
                                )}
                                {suggestion.type === 'linkedin' && (
                                  <Link className="h-4 w-4 text-info-600" />
                                )}
                                {suggestion.type === 'introduction' && (
                                  <Users className="h-4 w-4 text-purple-500" />
                                )}
                                {suggestion.type === 'meeting' && (
                                  <Calendar className="h-4 w-4 text-success-600" />
                                )}

                                <div className="flex-1">
                                  <div className="font-medium">
                                    {suggestion.title}
                                  </div>
                                  <div className="text-xs text-muted-foreground">
                                    {suggestion.description}
                                  </div>
                                </div>

                                <Badge variant="outline" className="text-xs">
                                  {suggestion.effort_level} effort
                                </Badge>
                              </div>
                            ))}
                        </div>
                      </div>
                    )}

                    {/* Actions */}
                    <div className="flex items-center gap-2 pt-2 border-t">
                      <Button
                        size="sm"
                        onClick={() =>
                          handleRecommendationAction(
                            recommendation.id,
                            'contact'
                          )
                        }
                        disabled={
                          recommendation.status === 'contacted' ||
                          recommendation.status === 'connected'
                        }
                      >
                        {recommendation.status === 'contacted' ? (
                          <>
                            <CheckCircle className="h-4 w-4 mr-2" />
                            Contacted
                          </>
                        ) : (
                          <>
                            <Mail className="h-4 w-4 mr-2" />
                            Contact
                          </>
                        )}
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          handleRecommendationAction(
                            recommendation.id,
                            'connect'
                          )
                        }
                        disabled={recommendation.status === 'connected'}
                      >
                        {recommendation.status === 'connected' ? (
                          <>
                            <CheckCircle className="h-4 w-4 mr-2" />
                            Connected
                          </>
                        ) : (
                          <>
                            <Link className="h-4 w-4 mr-2" />
                            Connect
                          </>
                        )}
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          handleRecommendationAction(
                            recommendation.id,
                            'dismiss'
                          )
                        }
                        disabled={recommendation.status === 'dismissed'}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            /* Engagement Suggestions Tab */
            <div className="space-y-4">
              {engagementSuggestions.length === 0 ? (
                <div className="text-center py-8">
                  <MessageCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                  <h3 className="text-lg font-medium mb-2">All caught up!</h3>
                  <p className="text-muted-foreground text-sm">
                    No follow-up suggestions at the moment.
                  </p>
                </div>
              ) : (
                engagementSuggestions.map((suggestion) => (
                  <div
                    key={suggestion.id}
                    className="border rounded-lg p-4 space-y-3 hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <h4
                            className="font-medium text-sm cursor-pointer hover:text-primary"
                            onClick={() =>
                              onContactSelect?.(suggestion.contact_id)
                            }
                          >
                            {suggestion.contact_name}
                          </h4>
                          <Badge
                            className={getUrgencyColor(suggestion.urgency)}
                          >
                            {suggestion.urgency} urgency
                          </Badge>
                        </div>
                        <p className="text-sm font-medium">
                          {suggestion.title}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {suggestion.description}
                        </p>
                      </div>
                    </div>

                    {suggestion.context.days_since_contact && (
                      <div className="text-xs text-muted-foreground">
                        Last contact: {suggestion.context.days_since_contact}{' '}
                        days ago
                      </div>
                    )}

                    <div className="flex gap-2">
                      {suggestion.recommended_actions
                        .slice(0, 2)
                        .map((action, index) => (
                          <Button key={index} size="sm" variant="outline">
                            {action.channel === 'email' && (
                              <Mail className="h-4 w-4 mr-2" />
                            )}
                            {action.channel === 'phone' && (
                              <Phone className="h-4 w-4 mr-2" />
                            )}
                            {action.channel === 'linkedin' && (
                              <Link className="h-4 w-4 mr-2" />
                            )}
                            {action.channel === 'meeting' && (
                              <Calendar className="h-4 w-4 mr-2" />
                            )}
                            {action.action}
                          </Button>
                        ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
};

export default ConnectionRecommendationsPanel;
