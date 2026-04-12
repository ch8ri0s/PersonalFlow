// SPDX-License-Identifier: EUPL-1.2
/**
 * Types for the Connection Recommendations feature.
 *
 * Shared across ConnectionRecommendationsPanel, RecommendationCard,
 * EngagementSuggestionsTab, and the useConnectionRecommendations hook.
 */

/**
 * Connection recommendation from backend intelligence service
 */
export interface ConnectionRecommendation {
  id: string;
  contact: {
    id: string;
    name: string;
    title?: string;
    company?: string;
    email?: string;
    avatarUrl?: string;
    industry?: string;
  };
  recommendationType:
    | 'mutual_connections'
    | 'similar_industry'
    | 'complementary_skills'
    | 'geographic_proximity'
    | 'shared_interests';
  confidenceScore: number; // 0-1 scale
  reasoning: {
    primaryReason: string;
    supportingFactors: string[];
    mutualConnections?: Array<{
      id: string;
      name: string;
    }>;
    sharedAttributes?: string[];
    potentialValue: string;
  };
  engagementSuggestions: Array<{
    type: 'email' | 'linkedin' | 'introduction' | 'event' | 'meeting';
    title: string;
    description: string;
    effortLevel: 'low' | 'medium' | 'high';
  }>;
  priority: 'high' | 'medium' | 'low';
  status?: 'new' | 'viewed' | 'contacted' | 'connected' | 'dismissed';
}

/**
 * Engagement suggestion data
 */
export interface EngagementSuggestion {
  id: string;
  contactId: string;
  contactName: string;
  suggestionType:
    | 'follow_up'
    | 'reconnect'
    | 'introduction'
    | 'event_invite'
    | 'content_share';
  urgency: 'high' | 'medium' | 'low';
  title: string;
  description: string;
  context: {
    lastInteraction?: string;
    daysSinceContact?: number;
    triggerEvent?: string;
    relevantContent?: string;
  };
  recommendedActions: Array<{
    action: string;
    channel: 'email' | 'phone' | 'linkedin' | 'meeting';
    template?: string;
  }>;
}

export type RecommendationAction = 'contact' | 'dismiss' | 'connect';
