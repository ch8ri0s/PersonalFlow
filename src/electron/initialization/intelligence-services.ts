// SPDX-License-Identifier: EUPL-1.2
/**
 * Intelligence Services Initialization
 * AI, embeddings, and intelligence services
 */

import { app } from 'electron';
import path from 'path';
import { logger } from '../../utils/logger';
import type { MainDatabaseService } from '../../main/db/MainDatabaseService';
import type { EntityService } from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';
import { TransformersService } from '../../services/kg/TransformersService';
import { HTMLParserService } from '../../services/kg/HTMLParserService';
import { StructuredOutputValidator } from '../../services/kg/StructuredOutputValidator';
import { EntityEmbeddingService } from '../../services/kg/EntityEmbeddingService';
import { RepositoryManager } from '../../repositories/RepositoryManager';
import { AIProviderManager } from '../../services/ai/AIProviderManager';
import { AIProcessManager } from '../../services/ai/AIProcessManager';
import { IntelligenceServiceFacade } from '../../services/kg/IntelligenceServiceFacade';

/**
 * Initialize AI and intelligence services
 */
export async function initializeIntelligenceServices(
  db: MainDatabaseService,
  dependencies: {
    kgEntityService: EntityService;
    kgRelationshipService: RelationshipService;
    kgSearchService: SearchService;
    htmlParserService: HTMLParserService;
    structuredOutputValidator: StructuredOutputValidator;
  }
): Promise<{
  transformersService: TransformersService;
  aiProviderManager: AIProviderManager;
  aiProcessManager: AIProcessManager;
  entityEmbeddingService: EntityEmbeddingService;
  kgIntelligenceService: IntelligenceServiceFacade;
  repositoryManager: RepositoryManager;
}> {
  const {
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    htmlParserService,
    structuredOutputValidator,
  } = dependencies;

  const transformersService = new TransformersService(db as any, {
    useLocalModels: true,
    embeddingModel: 'Xenova/all-MiniLM-L6-v2',
    textModel: 'onnx-community/gemma-3-1b-it-ONNX',
    cacheModels: true,
    modelsPath: path.join(app.getPath('userData'), 'models'),
  });
  await transformersService.initialize();
  logger.info('TransformersService initialized with Gemma-3-1B-IT model');

  // Initialize AIProviderManager for provider abstraction
  const aiProviderManager = new AIProviderManager(db as any, {
    preferredProvider: 'auto',
    enableFallback: true,
  });
  await aiProviderManager.initialize();
  logger.info(
    '✓ AIProviderManager initialized (auto: Ollama → Transformers fallback)'
  );
  logger.info(`✓ Active AI provider: ${aiProviderManager.getActiveProvider()}`);

  // Initialize AIProcessManager for isolated AI operations
  const aiProcessManager = new AIProcessManager({
    maxRestartAttempts: 3,
    healthCheckInterval: 10000, // 10 seconds
    healthCheckTimeout: 5000, // 5 seconds
    requestTimeout: 30000, // 30 seconds
  });

  // Spawn AI worker process in background - don't block initialization
  // The main process can still use AIProviderManager directly as fallback
  aiProcessManager
    .spawn()
    .then(() => {
      const status = aiProcessManager.getStatus();
      logger.info('✓ AIProcessManager worker spawned', {
        isRunning: status.isRunning,
        isHealthy: status.isHealthy,
        pid: status.processId,
      });
    })
    .catch((error) => {
      // Log error but don't fail initialization - main thread AI is still available
      logger.warn('AIProcessManager spawn failed, using main thread fallback', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    });
  logger.info('✓ AIProcessManager initialized (worker spawning in background)');

  // Initialize RepositoryManager
  const repositoryManager = new RepositoryManager(db as any);
  await repositoryManager.initialize();
  logger.info('RepositoryManager initialized');

  const vectorRepository = repositoryManager.getVectorRepository();
  const entityRepository = repositoryManager.getEntityRepository();

  // Initialize EntityEmbeddingService
  const entityEmbeddingService = new EntityEmbeddingService(
    db as any,
    transformersService,
    vectorRepository || undefined,
    entityRepository
  );
  await entityEmbeddingService.initialize();
  logger.info(
    'EntityEmbeddingService initialized' +
      (vectorRepository ? ' with vector search support' : '')
  );

  // Initialize IntelligenceServiceFacade
  const kgIntelligenceService = new IntelligenceServiceFacade(
    db as any,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    aiProviderManager,
    htmlParserService,
    structuredOutputValidator,
    undefined, // suggestionService
    undefined, // auditLogService
    entityRepository
  );
  await kgIntelligenceService.initialize();
  logger.info('✓ IntelligenceServiceFacade initialized with AIProviderManager');
  logger.info(
    '✓ IntelligenceService refactoring complete: 1 monolithic → 5 specialized services'
  );
  logger.info(
    '✓ AI provider abstraction active: supports Ollama + Transformers.js with fallback'
  );

  return {
    transformersService,
    aiProviderManager,
    aiProcessManager,
    entityEmbeddingService,
    kgIntelligenceService,
    repositoryManager,
  };
}
