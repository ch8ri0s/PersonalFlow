// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Avatar, AvatarFallback, Badge, Button } from '../../ui';
import {
  Users,
  Star,
  Link,
  Building,
  Mail,
  Calendar,
  CheckCircle,
  X,
} from 'lucide-react';
import type {
  ConnectionRecommendation,
  RecommendationAction,
} from '../types/connectionRecommendationTypes';

interface RecommendationCardProps {
  recommendation: ConnectionRecommendation;
  onContactSelect?: (contactId: string) => void;
  onAction: (recommendationId: string, action: RecommendationAction) => void;
}

// ---------------------------------------------------------------------------
// Helper functions
// ---------------------------------------------------------------------------

function getConfidenceColor(score: number): string {
  if (score >= 0.8) return 'text-success-600 bg-success-100';
  if (score >= 0.6) return 'text-info-600 bg-info-100';
  if (score >= 0.4) return 'text-warning-600 bg-warning-100';
  return 'text-gray-600 bg-gray-100';
}

function getPriorityColor(priority: string): string {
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
}

function getRecommendationIcon(type: string): React.ReactNode {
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
}

function getEngagementIcon(type: string): React.ReactNode {
  switch (type) {
    case 'email':
      return <Mail className="h-4 w-4 text-info-600" />;
    case 'linkedin':
      return <Link className="h-4 w-4 text-info-600" />;
    case 'introduction':
      return <Users className="h-4 w-4 text-purple-500" />;
    case 'meeting':
      return <Calendar className="h-4 w-4 text-success-600" />;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export const RecommendationCard: React.FC<RecommendationCardProps> = ({
  recommendation,
  onContactSelect,
  onAction,
}) => {
  const { t } = useTranslation();
  const { contact, reasoning, status } = recommendation;

  const initials = contact.name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2);

  return (
    <div className="border rounded-lg p-4 space-y-4 hover:bg-muted/50 transition-colors">
      {/* Contact Info Header */}
      <div className="flex items-start gap-4">
        <Avatar className="h-12 w-12">
          <AvatarFallback>{initials}</AvatarFallback>
        </Avatar>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h4
              className="font-medium text-sm cursor-pointer hover:text-primary"
              role="button"
              tabIndex={0}
              onClick={() => onContactSelect?.(contact.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onContactSelect?.(contact.id);
                }
              }}
            >
              {contact.name}
            </h4>
            <Badge className={getPriorityColor(recommendation.priority)}>
              {recommendation.priority}
            </Badge>
          </div>

          {contact.title && (
            <p className="text-sm text-muted-foreground">
              {contact.title}
              {contact.company &&
                ` ${t('intelligence.recommendations.atCompany', { company: contact.company })}`}
            </p>
          )}

          {contact.industry && (
            <p className="text-xs text-muted-foreground mt-1">
              {contact.industry}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div
            className={`px-2 py-1 rounded-full text-xs font-medium ${getConfidenceColor(recommendation.confidence_score)}`}
          >
            {(recommendation.confidence_score * 100).toFixed(0)}%{' '}
            {t('intelligence.recommendations.match')}
          </div>
          {getRecommendationIcon(recommendation.recommendation_type)}
        </div>
      </div>

      {/* Reasoning */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="text-sm font-medium">
            {t('intelligence.recommendations.whyConnect')}:
          </div>
          <div className="text-sm text-muted-foreground">
            {reasoning.primary_reason}
          </div>
        </div>

        {reasoning.mutual_connections &&
          reasoning.mutual_connections.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">
                {t('intelligence.recommendations.mutualConnections')}:
              </span>
              <div className="flex gap-1">
                {reasoning.mutual_connections.slice(0, 3).map((connection) => (
                  <Badge
                    key={connection.id}
                    variant="outline"
                    className="text-xs"
                  >
                    {connection.name}
                  </Badge>
                ))}
                {reasoning.mutual_connections.length > 3 && (
                  <Badge variant="outline" className="text-xs">
                    +{reasoning.mutual_connections.length - 3}{' '}
                    {t('intelligence.recommendations.more')}
                  </Badge>
                )}
              </div>
            </div>
          )}

        {reasoning.potential_value && (
          <div className="text-sm text-info-600 bg-info-50 p-2 rounded">
            {reasoning.potential_value}
          </div>
        )}
      </div>

      {/* Engagement Suggestions */}
      {recommendation.engagement_suggestions.length > 0 && (
        <div className="space-y-2">
          <div className="text-sm font-medium">
            {t('intelligence.recommendations.howToConnect')}:
          </div>
          <div className="grid grid-cols-1 gap-2">
            {recommendation.engagement_suggestions
              .slice(0, 2)
              .map((suggestion) => (
                <div
                  key={`${recommendation.id}-${suggestion.type}-${suggestion.title}`}
                  className="flex items-center gap-3 text-sm p-2 bg-muted/50 rounded"
                >
                  {getEngagementIcon(suggestion.type)}

                  <div className="flex-1">
                    <div className="font-medium">{suggestion.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {suggestion.description}
                    </div>
                  </div>

                  <Badge variant="outline" className="text-xs">
                    {suggestion.effort_level}{' '}
                    {t('intelligence.recommendations.effort')}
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
          onClick={() => onAction(recommendation.id, 'contact')}
          disabled={status === 'contacted' || status === 'connected'}
        >
          {status === 'contacted' ? (
            <>
              <CheckCircle className="h-4 w-4 mr-2" />
              {t('intelligence.recommendations.contacted')}
            </>
          ) : (
            <>
              <Mail className="h-4 w-4 mr-2" />
              {t('intelligence.recommendations.contact')}
            </>
          )}
        </Button>

        <Button
          size="sm"
          variant="outline"
          onClick={() => onAction(recommendation.id, 'connect')}
          disabled={status === 'connected'}
        >
          {status === 'connected' ? (
            <>
              <CheckCircle className="h-4 w-4 mr-2" />
              {t('intelligence.recommendations.connected')}
            </>
          ) : (
            <>
              <Link className="h-4 w-4 mr-2" />
              {t('intelligence.recommendations.connect')}
            </>
          )}
        </Button>

        <Button
          size="sm"
          variant="ghost"
          onClick={() => onAction(recommendation.id, 'dismiss')}
          disabled={status === 'dismissed'}
          aria-label={t('intelligence.recommendations.dismiss')}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
};
