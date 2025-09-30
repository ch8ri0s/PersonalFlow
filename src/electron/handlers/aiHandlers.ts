/**
 * AI and Machine Learning Handlers
 * Handles AI/ML related IPC operations including local model info, intelligence operations
 */

import { ipcMain } from 'electron';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';

// eslint-disable-next-line max-lines-per-function -- AI handlers require comprehensive IPC registration for multiple AI operations
export function registerAiHandlers(): void {
  logger.info('Registering AI handlers...');

  // Get local AI model information
  ipcMain.handle('ai:getLocalModelInfo', async () => {
    try {
      // Reserved for future service integration
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const services = getServices();

      // Get model info from IntelligenceService
      const modelInfo = {
        textGeneration: {
          model: 'Xenova/flan-t5-base',
          parameters: '580M',
          status: 'loaded',
          description:
            'Enhanced Flan-T5 model for text generation and entity extraction',
        },
        embeddings: {
          model: 'Xenova/all-MiniLM-L6-v2',
          dimensions: 384,
          status: 'loaded',
          description: 'Sentence transformer for semantic similarity',
        },
        localFirst: true,
        privacyCompliant: true,
        offlineCapable: true,
      };

      return {
        success: true,
        data: modelInfo,
      };
    } catch (error) {
      logger.error('AI model info error:', error as any);
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to get AI model info',
      };
    }
  });

  // Get AI service status
  ipcMain.handle('ai:getStatus', async () => {
    try {
      const services = getServices();

      if (!services) {
        throw new Error('Services not available');
      }

      const status = {
        intelligenceService: !!services.kgIntelligenceService,
        transformersService: true, // Part of IntelligenceService
        htmlParserService: true, // Part of IntelligenceService
        localModelsReady: true,
        embeddingsEnabled: process.env.ENABLE_EMBEDDINGS === 'true',
      };

      return {
        success: true,
        data: status,
      };
    } catch (error) {
      logger.error('AI status check error:', error as any);
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to check AI status',
      };
    }
  });

  // Generate embeddings for text
  ipcMain.handle('ai:generateEmbedding', async (event, { text }) => {
    try {
      const services = getServices();

      if (!services || !services.kgIntelligenceService) {
        throw new Error('Intelligence service not available');
      }

      return await services.kgIntelligenceService.generateEmbedding(text);
    } catch (error) {
      logger.error('AI embedding generation error:', error as any);
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to generate embedding',
      };
    }
  });

  // Extract entities from text using AI
  ipcMain.handle(
    'ai:extractEntities',
    async (event, { text, html, entityTypes, options }) => {
      try {
        const services = getServices();

        if (!services || !services.kgIntelligenceService) {
          throw new Error('Intelligence service not available');
        }

        return await services.kgIntelligenceService.extractEntities({
          text,
          html,
          entity_types: entityTypes,
          use_llm: true,
          parse_html: !!html,
          ...options,
        });
      } catch (error) {
        logger.error('AI entity extraction error:', error as any);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to extract entities',
        };
      }
    }
  );

  // Generate text using AI
  ipcMain.handle('ai:generateText', async (event, { prompt, options }) => {
    try {
      const services = getServices();

      if (!services || !services.kgIntelligenceService) {
        throw new Error('Intelligence service not available');
      }

      return await services.kgIntelligenceService.generateText({
        prompt,
        ...options,
      });
    } catch (error) {
      logger.error('AI text generation error:', error as any);
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to generate text',
      };
    }
  });

  // Analyze for duplicates using AI
  ipcMain.handle(
    'ai:analyzeDuplicates',
    async (event, { entity1, entity2, entityType }) => {
      try {
        const services = getServices();

        if (!services || !services.kgIntelligenceService) {
          throw new Error('Intelligence service not available');
        }

        // Use the intelligence service for duplicate analysis
        // This would use embeddings and LLM analysis for better duplicate detection
        return await services.kgIntelligenceService.analyzeDuplicates(
          entity1,
          entity2,
          entityType
        );
      } catch (error) {
        logger.error('AI duplicate analysis error:', error as any);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to analyze duplicates',
        };
      }
    }
  );

  // Enrich entity using AI
  ipcMain.handle(
    'ai:enrichEntity',
    async (event, { entityId, enrichmentType }) => {
      try {
        const services = getServices();

        if (!services || !services.kgIntelligenceService) {
          throw new Error('Intelligence service not available');
        }

        return await services.kgIntelligenceService.enrichEntity({
          entity_id: entityId,
          enrichment_type: enrichmentType,
        });
      } catch (error) {
        logger.error('AI entity enrichment error:', error as any);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : 'Failed to enrich entity',
        };
      }
    }
  );

  // Parse HTML content using AI
  ipcMain.handle('ai:parseHtml', async (event, { html, url, parseType }) => {
    try {
      const services = getServices();

      if (!services || !services.kgIntelligenceService) {
        throw new Error('Intelligence service not available');
      }

      // Use intelligence service's HTML parsing capabilities
      return await services.kgIntelligenceService.parseHtmlContent({
        html,
        url,
        parse_type: parseType || 'auto',
      });
    } catch (error) {
      logger.error('AI HTML parsing error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to parse HTML',
      };
    }
  });

  // Get AI processing statistics
  ipcMain.handle('ai:getStats', async () => {
    try {
      const services = getServices();

      if (!services || !services.kgIntelligenceService) {
        throw new Error('Intelligence service not available');
      }

      const stats = await services.kgIntelligenceService.getProcessingStats();

      return {
        success: true,
        data: stats,
      };
    } catch (error) {
      logger.error('AI stats error:', error as any);
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to get AI stats',
      };
    }
  });

  logger.info('AI handlers registered successfully');
}

/**
 * Cleanup AI handlers
 */
export function cleanupAiHandlers(): void {
  const channels = [
    'ai:getLocalModelInfo',
    'ai:getStatus',
    'ai:generateEmbedding',
    'ai:extractEntities',
    'ai:generateText',
    'ai:analyzeDuplicates',
    'ai:enrichEntity',
    'ai:parseHtml',
    'ai:getStats',
  ];

  channels.forEach((channel) => {
    ipcMain.removeHandler(channel);
  });

  logger.info('AI handlers cleaned up');
}
