// SPDX-License-Identifier: EUPL-1.2
/**
 * Types for the Connection Recommendations feature.
 *
 * Shared across ConnectionRecommendationsPanel, RecommendationCard,
 * EngagementSuggestionsTab, and the useConnectionRecommendations hook.
 *
 * Field names use snake_case to match backend convention (IPC returns snake_case).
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
export interface EngagementSuggestion {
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

export type RecommendationAction = 'contact' | 'dismiss' | 'connect';
