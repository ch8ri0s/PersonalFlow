import { ipcMain } from 'electron';
import type {
  IntelligenceService,
  EmbeddingOptions,
  EntityExtractionOptions,
  RelationshipInferenceOptions,
  DeduplicationOptions,
} from '../../../services/kg/IntelligenceService';
import { logger } from '../../../utils/logger';

/**
 * Register all AI intelligence-related IPC handlers
 * Unified handler for all AI/ML operations in the Knowledge Graph
 */
export function registerIntelligenceHandlers(
  intelligenceService: IntelligenceService
) {
  logger.info('Registering intelligence IPC handlers...');

  /**
   * Generate text embeddings
   */
  ipcMain.handle(
    'intelligence:generateEmbedding',
    async (event, options: EmbeddingOptions) => {
      try {
        logger.debug('IPC intelligence:generateEmbedding called', {
          textLength: options.text.length,
          model: options.model,
          dimensions: options.dimensions,
        });

        const result = await intelligenceService.generateEmbedding(options);

        if (result.success) {
          logger.debug('Embedding generation completed', {
            textLength: options.text.length,
            embeddingSize: result.data?.length || 0,
          });
        } else {
          logger.error('Failed to generate embedding', {
            error: result.error,
            textLength: options.text.length,
          });
        }

        // Convert Float32Array to regular array for IPC serialization
        return {
          ...result,
          data: result.data ? Array.from(result.data) : null,
        };
      } catch (error) {
        logger.error('Error in intelligence:generateEmbedding handler', {
          error: (error as Error).message,
          textLength: options.text.length,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Store embedding for an entity
   */
  ipcMain.handle(
    'intelligence:storeEmbedding',
    async (event, entityId: string, embedding: number[]) => {
      try {
        logger.debug('IPC intelligence:storeEmbedding called', {
          entityId,
          embeddingSize: embedding.length,
        });

        // Convert regular array back to Float32Array
        const embeddingArray = new Float32Array(embedding);

        const result = await intelligenceService.storeEmbedding(
          entityId,
          embeddingArray
        );

        if (result.success) {
          logger.debug('Embedding stored successfully', { entityId });
        } else {
          logger.error('Failed to store embedding', {
            error: result.error,
            entityId,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in intelligence:storeEmbedding handler', {
          error: (error as Error).message,
          entityId,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Extract entities from text
   */
  ipcMain.handle(
    'intelligence:extractEntities',
    async (event, options: EntityExtractionOptions) => {
      try {
        logger.debug('IPC intelligence:extractEntities called', {
          textLength: options.text.length,
          entityTypesCount: options.entity_types?.length || 0,
          confidenceThreshold: options.confidence_threshold,
        });

        const result = await intelligenceService.extractEntities(options);

        if (result.success) {
          logger.debug('Entity extraction completed', {
            textLength: options.text.length,
            entitiesFound: result.data?.length || 0,
          });
        } else {
          logger.error('Failed to extract entities', {
            error: result.error,
            textLength: options.text.length,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in intelligence:extractEntities handler', {
          error: (error as Error).message,
          textLength: options.text.length,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Infer relationships between entities
   */
  ipcMain.handle(
    'intelligence:inferRelationships',
    async (event, options: RelationshipInferenceOptions) => {
      try {
        logger.debug('IPC intelligence:inferRelationships called', {
          entityId: options.entity_id,
          maxSuggestions: options.max_suggestions,
          confidenceThreshold: options.confidence_threshold,
        });

        const result = await intelligenceService.inferRelationships(options);

        if (result.success) {
          logger.debug('Relationship inference completed', {
            entityId: options.entity_id,
            relationsInferred: result.data?.length || 0,
          });
        } else {
          logger.error('Failed to infer relationships', {
            error: result.error,
            entityId: options.entity_id,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in intelligence:inferRelationships handler', {
          error: (error as Error).message,
          entityId: options.entity_id,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Find and group duplicate entities
   */
  ipcMain.handle(
    'intelligence:findDuplicateGroups',
    async (event, options: DeduplicationOptions) => {
      try {
        logger.debug('IPC intelligence:findDuplicateGroups called', {
          entityType: options.entity_type,
          entitiesCount: options.entities?.length || 0,
          similarityThreshold: options.similarity_threshold,
          autoMerge: options.auto_merge,
        });

        const result = await intelligenceService.findDuplicateGroups(options);

        if (result.success) {
          logger.debug('Duplicate group finding completed', {
            entityType: options.entity_type,
            groupsFound: result.data?.length || 0,
          });
        } else {
          logger.error('Failed to find duplicate groups', {
            error: result.error,
            entityType: options.entity_type,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in intelligence:findDuplicateGroups handler', {
          error: (error as Error).message,
          entityType: options.entity_type,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Generate insights about an entity
   */
  ipcMain.handle(
    'intelligence:generateInsights',
    async (event, entityId: string) => {
      try {
        logger.debug('IPC intelligence:generateInsights called', { entityId });

        const result = await intelligenceService.generateInsights(entityId);

        if (result.success) {
          logger.debug('Insights generation completed', {
            entityId,
            insightsCount: result.data?.length || 0,
          });
        } else {
          logger.error('Failed to generate insights', {
            error: result.error,
            entityId,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in intelligence:generateInsights handler', {
          error: (error as Error).message,
          entityId,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Store insight as observation
   */
  ipcMain.handle(
    'intelligence:storeInsight',
    async (event, insight: any, userId?: string) => {
      try {
        logger.debug('IPC intelligence:storeInsight called', {
          entityId: insight.entity_id,
          insightType: insight.insight_type,
          userId,
        });

        const result = await intelligenceService.storeInsight(insight, userId);

        if (result.success) {
          logger.debug('Insight stored successfully', {
            entityId: insight.entity_id,
            insightType: insight.insight_type,
          });
        } else {
          logger.error('Failed to store insight', {
            error: result.error,
            entityId: insight.entity_id,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in intelligence:storeInsight handler', {
          error: (error as Error).message,
          entityId: insight?.entity_id,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Analyze text for sentiment and topics
   */
  ipcMain.handle(
    'intelligence:analyzeText',
    async (
      event,
      text: string,
      options?: {
        analyze_sentiment?: boolean;
        extract_topics?: boolean;
        extract_keywords?: boolean;
        language?: string;
      }
    ) => {
      try {
        logger.debug('IPC intelligence:analyzeText called', {
          textLength: text.length,
          analyzeSentiment: options?.analyze_sentiment,
          extractTopics: options?.extract_topics,
          extractKeywords: options?.extract_keywords,
        });

        // Basic text analysis implementation
        const analysis: any = {
          text_length: text.length,
          word_count: text.split(/\s+/).filter((w) => w.length > 0).length,
          character_count: text.length,
          language: options?.language || 'en',
        };

        if (options?.analyze_sentiment) {
          // Simple sentiment analysis based on word patterns
          const positiveWords = [
            'good',
            'great',
            'excellent',
            'amazing',
            'wonderful',
            'fantastic',
            'love',
            'like',
          ];
          const negativeWords = [
            'bad',
            'terrible',
            'awful',
            'hate',
            'dislike',
            'poor',
            'worst',
          ];

          const words = text.toLowerCase().split(/\W+/);
          const positiveCount = words.filter((word) =>
            positiveWords.includes(word)
          ).length;
          const negativeCount = words.filter((word) =>
            negativeWords.includes(word)
          ).length;

          let sentiment: string;
          let score: number;

          if (positiveCount > negativeCount) {
            sentiment = 'positive';
            score = Math.min(
              ((positiveCount - negativeCount) / words.length) * 10,
              1
            );
          } else if (negativeCount > positiveCount) {
            sentiment = 'negative';
            score = Math.max(
              ((negativeCount - positiveCount) / words.length) * -10,
              -1
            );
          } else {
            sentiment = 'neutral';
            score = 0;
          }

          analysis.sentiment = {
            sentiment,
            score,
            confidence: 0.6, // Basic confidence level
          };
        }

        if (options?.extract_keywords) {
          // Simple keyword extraction
          const words = text
            .toLowerCase()
            .split(/\W+/)
            .filter((w) => w.length > 3);
          const wordFreq: Record<string, number> = {};

          words.forEach((word) => {
            wordFreq[word] = (wordFreq[word] || 0) + 1;
          });

          const keywords = Object.entries(wordFreq)
            .sort(([, a], [, b]) => b - a)
            .slice(0, 10)
            .map(([word, count]) => ({
              word,
              count,
              relevance: count / words.length,
            }));

          analysis.keywords = keywords;
        }

        if (options?.extract_topics) {
          // Basic topic detection based on keywords
          const topicKeywords = {
            business: [
              'company',
              'business',
              'market',
              'sales',
              'revenue',
              'profit',
            ],
            technology: [
              'software',
              'system',
              'data',
              'api',
              'code',
              'development',
            ],
            meeting: [
              'meeting',
              'discuss',
              'agenda',
              'schedule',
              'presentation',
            ],
            personal: ['family', 'personal', 'home', 'private', 'individual'],
          };

          const words = text.toLowerCase().split(/\W+/);
          const topicScores: Record<string, number> = {};

          for (const [topic, keywords] of Object.entries(topicKeywords)) {
            const matches = words.filter((word) =>
              keywords.includes(word)
            ).length;
            if (matches > 0) {
              topicScores[topic] = matches / words.length;
            }
          }

          analysis.topics = Object.entries(topicScores)
            .map(([topic, score]) => ({
              topic,
              score,
              confidence: Math.min(score * 5, 1),
            }))
            .sort((a, b) => b.score - a.score);
        }

        logger.debug('Text analysis completed', {
          textLength: text.length,
          analysisComponents: Object.keys(analysis).length,
        });

        return {
          success: true,
          data: analysis,
          error: null,
        };
      } catch (error) {
        logger.error('Error in intelligence:analyzeText handler', {
          error: (error as Error).message,
          textLength: text.length,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Get AI recommendations for an entity
   */
  ipcMain.handle(
    'intelligence:getRecommendations',
    async (event, entityId: string, recommendationType: string = 'general') => {
      try {
        logger.debug('IPC intelligence:getRecommendations called', {
          entityId,
          recommendationType,
        });

        // Generate insights first, then create recommendations
        const insightsResult =
          await intelligenceService.generateInsights(entityId);

        const recommendations: any[] = [];

        if (insightsResult.success && insightsResult.data) {
          for (const insight of insightsResult.data) {
            if (insight.recommendations && insight.recommendations.length > 0) {
              recommendations.push({
                type: insight.insight_type,
                title: insight.description,
                actions: insight.recommendations,
                confidence: insight.confidence,
                actionable: insight.actionable,
                priority:
                  insight.confidence > 0.8
                    ? 'high'
                    : insight.confidence > 0.6
                      ? 'medium'
                      : 'low',
              });
            }
          }
        }

        // Add some general recommendations based on entity analysis
        if (recommendationType === 'general') {
          recommendations.push({
            type: 'data_completeness',
            title: 'Complete entity information',
            actions: [
              'Add missing contact details',
              'Update entity relationships',
            ],
            confidence: 0.7,
            actionable: true,
            priority: 'medium',
          });
        }

        logger.debug('Recommendations generated', {
          entityId,
          recommendationsCount: recommendations.length,
        });

        return {
          success: true,
          data: recommendations,
          error: null,
        };
      } catch (error) {
        logger.error('Error in intelligence:getRecommendations handler', {
          error: (error as Error).message,
          entityId,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  logger.info('Intelligence IPC handlers registered successfully');
}
