import { ServiceResult } from '../../../types/services';
import {
  RecommendationOptions,
  Recommendation,
  SuggestionOptions,
  EngagementSuggestion,
  ActionableInsight
} from '../types';

export interface IRelationshipInsightsEngine {
  getConnectionRecommendations(
    contactId: string,
    options?: RecommendationOptions
  ): Promise<ServiceResult<Recommendation[]>>;
  getEngagementSuggestions(
    options?: SuggestionOptions
  ): Promise<ServiceResult<EngagementSuggestion[]>>;
  generateActionableInsights(contactId: string): Promise<ServiceResult<ActionableInsight[]>>;
  identifyRelationshipRisks(contactId: string): Promise<ServiceResult<Array<{
    risk: string;
    severity: 'high' | 'medium' | 'low';
    mitigation: string;
  }>>>;
  identifyGrowthOpportunities(contactId: string): Promise<ServiceResult<Array<{
    opportunity: string;
    potential: 'high' | 'medium' | 'low';
    nextSteps: string[];
  }>>>;
  suggestNextBestAction(contactId: string): Promise<ServiceResult<{
    action: string;
    reason: string;
    expectedOutcome: string;
  }>>;
}