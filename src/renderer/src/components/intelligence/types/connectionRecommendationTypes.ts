// SPDX-License-Identifier: EUPL-1.2
/**
 * Types for the Connection Recommendations feature.
 *
 * Only `EngagementSuggestion` is live today: it types the
 * `relationship:getEngagementSuggestions` operation in
 * `src/renderer/src/ipc/operations/intelligenceOperations.ts`, which is the
 * one channel of this family that a main-process handler actually serves
 * (`relationshipHandlers.ts`).
 *
 * The remaining types describe the not-yet-built recommendations UI. The
 * components this file previously claimed to be shared with
 * (ConnectionRecommendationsPanel, RecommendationCard, EngagementSuggestionsTab)
 * have never existed — see issue #741 for the surfacing work.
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
 * Engagement suggestion data.
 *
 * camelCase — the backend emits snake_case, and `relationshipClient` applies the
 * standard camelCase response transform (Story 55.2, app-wide convention). No
 * localized prose: the backend supplies i18n keys + params (`titleKey`,
 * `descriptionKey`, `descriptionParams`, `actionKey`) and the renderer
 * localizes them via `useTranslation()`.
 */
export interface EngagementSuggestion {
  id: string;
  contactId: string;
  contactName: string | null;
  suggestionType:
    | 'follow_up'
    | 'reconnect'
    | 'introduction'
    | 'event_invite'
    | 'content_share';
  urgency: 'high' | 'medium' | 'low';
  /** i18n key for the title; interpolate with {@link descriptionParams}. */
  titleKey: string;
  /** i18n key for the body. */
  descriptionKey: string;
  /** Interpolation params shared by the title/description keys. */
  descriptionParams: { name: string | null; days: number };
  context: {
    /** Actual last interaction timestamp (ISO); null when never interacted. */
    lastInteraction?: string | null;
    daysSinceContact?: number;
    /** Which signal drove the score ('verification' | 'interaction'). */
    recencySource?: 'verification' | 'interaction';
    triggerEvent?: string;
    relevantContent?: string;
  };
  recommendedActions: Array<{
    /** i18n key for the action label. */
    actionKey: string;
    channel: 'email' | 'phone' | 'linkedin' | 'meeting';
    template?: string;
  }>;
}

export type RecommendationAction = 'contact' | 'dismiss' | 'connect';
