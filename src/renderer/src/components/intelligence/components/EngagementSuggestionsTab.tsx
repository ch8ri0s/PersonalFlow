// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Button } from '../../ui';
import { MessageCircle, Mail, Phone, Link, Calendar } from 'lucide-react';
import type { EngagementSuggestion } from '../types/connectionRecommendationTypes';

interface EngagementSuggestionsTabProps {
  suggestions: EngagementSuggestion[];
  onContactSelect?: (contactId: string) => void;
}

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

function getUrgencyColor(urgency: string): string {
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
}

function getChannelIcon(channel: string): React.ReactNode {
  switch (channel) {
    case 'email':
      return <Mail className="h-4 w-4 mr-2" />;
    case 'phone':
      return <Phone className="h-4 w-4 mr-2" />;
    case 'linkedin':
      return <Link className="h-4 w-4 mr-2" />;
    case 'meeting':
      return <Calendar className="h-4 w-4 mr-2" />;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export const EngagementSuggestionsTab: React.FC<
  EngagementSuggestionsTabProps
> = ({ suggestions, onContactSelect }) => {
  const { t } = useTranslation();

  if (suggestions.length === 0) {
    return (
      <div className="text-center py-8">
        <MessageCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
        <h3 className="text-lg font-medium mb-2">
          {t('intelligence.engagement.allCaughtUp')}
        </h3>
        <p className="text-muted-foreground text-sm">
          {t('intelligence.engagement.noSuggestions')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {suggestions.map((suggestion) => (
        <div
          key={suggestion.id}
          className="border rounded-lg p-4 space-y-3 hover:bg-muted/50 transition-colors"
        >
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <h4
                  className="font-medium text-sm cursor-pointer hover:text-primary"
                  role="button"
                  tabIndex={0}
                  onClick={() => onContactSelect?.(suggestion.contact_id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onContactSelect?.(suggestion.contact_id);
                    }
                  }}
                >
                  {suggestion.contact_name}
                </h4>
                <Badge className={getUrgencyColor(suggestion.urgency)}>
                  {suggestion.urgency} {t('intelligence.engagement.urgency')}
                </Badge>
              </div>
              <p className="text-sm font-medium">{suggestion.title}</p>
              <p className="text-sm text-muted-foreground">
                {suggestion.description}
              </p>
            </div>
          </div>

          {suggestion.context.days_since_contact && (
            <div className="text-xs text-muted-foreground">
              {t('intelligence.engagement.lastContact', {
                days: suggestion.context.days_since_contact,
              })}
            </div>
          )}

          <div className="flex gap-2">
            {suggestion.recommended_actions.slice(0, 2).map((action) => (
              <Button
                key={`${suggestion.id}-${action.channel}-${action.action}`}
                size="sm"
                variant="outline"
              >
                {getChannelIcon(action.channel)}
                {action.action}
              </Button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};
