// SPDX-License-Identifier: EUPL-1.2
/**
 * Embedding Coordinator - STUB for KG Architecture
 *
 * In the KG-first architecture, embeddings are handled by IntelligenceService
 * This is a compatibility stub to prevent breaking existing code
 */
import { logger } from '../../utils/logger';

/**
 * Stub implementation of EmbeddingCoordinator
 * Embeddings are now handled by the Knowledge Graph IntelligenceService
 */
export class EmbeddingCoordinator {
  private static initialized = false;

  /**
   * Initialize embedding coordinator (stub)
   * In KG architecture, this is handled by IntelligenceService
   */
  static async init(): Promise<boolean> {
    if (this.initialized) return true;

    logger.info(
      'EmbeddingCoordinator stub initialized - embeddings handled by KG IntelligenceService'
    );
    this.initialized = true;
    return true;
  }

  /**
   * Backfill embeddings for contacts (stub)
   * In KG architecture, this is handled by IntelligenceService
   */
  static async backfillThrottled(_contacts: any[]): Promise<void> {
    logger.info(
      'EmbeddingCoordinator.backfillThrottled - delegating to KG IntelligenceService'
    );
    // In a real implementation, this would call:
    // await intelligenceService.generateEmbeddingsForContacts(contacts);
  }

  /**
   * Upsert embedding for a single contact (stub)
   * In KG architecture, this is handled by IntelligenceService
   */
  static async upsertForContact(_contact: any): Promise<void> {
    logger.debug(
      'EmbeddingCoordinator.upsertForContact - delegating to KG IntelligenceService'
    );
    // In a real implementation, this would call:
    // await intelligenceService.generateEmbeddingForContact(contact);
  }

  /**
   * Search similar contacts (stub)
   * In KG architecture, this is handled by SearchService
   */
  static async searchSimilar(query: string, _limit = 10): Promise<any[]> {
    logger.debug(
      'EmbeddingCoordinator.searchSimilar - delegating to KG SearchService'
    );
    // In a real implementation, this would call:
    // return await searchService.semanticSearch(query, { limit, entityTypes: ['Contact'] });
    return [];
  }

  /**
   * Check if initialized
   */
  static isInitialized(): boolean {
    return this.initialized;
  }
}

export default EmbeddingCoordinator;
