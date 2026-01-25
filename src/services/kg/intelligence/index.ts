/**
 * Intelligence Service Specialized Components
 *
 * This module exports all specialized intelligence services that are used by
 * the IntelligenceServiceFacade to provide backward compatibility while
 * maintaining clean separation of concerns.
 *
 * Part of the IntelligenceService facade architecture
 */

export { EmbeddingService } from './EmbeddingService';
export { EntityExtractionService } from './EntityExtractionService';
export { RelationshipInferenceService } from './RelationshipInferenceService';
export { DuplicationIntelligenceService } from './DuplicationIntelligenceService';
export { InsightsService } from './InsightsService';
