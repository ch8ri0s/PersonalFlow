// SPDX-License-Identifier: EUPL-1.2
/**
 * Intelligence Services Initialization
 * AI, embeddings, and intelligence services
 */

import { app } from 'electron';
import path from 'path';
import { logger } from '../../utils/logger';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { EntityService } from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';
import { TransformersService } from '../../services/kg/TransformersService';
import { HTMLParserService } from '../../services/kg/HTMLParserService';
import { StructuredOutputValidator } from '../../services/kg/StructuredOutputValidator';
import { EntityEmbeddingService } from '../../services/kg/EntityEmbeddingService';
import { TransformersEmbeddingProvider } from '../../services/kg/embedding/providers/TransformersEmbeddingProvider';
import { EmbeddingBackfillService } from '../../services/kg/embedding/EmbeddingBackfillService';
import { RepositoryManager } from '../../repositories/RepositoryManager';
import { AIProviderManager } from '../../services/ai/AIProviderManager';
import { AIProcessManager } from '../../services/ai/AIProcessManager';
import { IntelligenceServiceFacade } from '../../services/kg/IntelligenceServiceFacade';
import { LLMProviderRegistry } from '../../services/ai/LLMProviderRegistry';
import type { SecureConfigService } from '../../services/kg/SecureConfigService';
import type { ConsentService } from '../../services/kg/privacy/ConsentService';
import type { IEntityRepository } from '../../repositories/interfaces/IEntityRepository';
import type { IVectorRepository } from '../../repositories/interfaces/IVectorRepository';

/**
 * Initialize AI and intelligence services
 */
export async function initializeIntelligenceServices(
  db: IDatabaseAccess,
  dependencies: {
    kgEntityService: EntityService;
    kgRelationshipService: RelationshipService;
    kgSearchService: SearchService;
    htmlParserService: HTMLParserService;
    structuredOutputValidator: StructuredOutputValidator;
    kgSettingsService: import('../../services/kg/SettingsService').SettingsService;
    secureConfigService: SecureConfigService;
    consentService: ConsentService;
  }
): Promise<{
  transformersService: TransformersService;
  aiProviderManager: AIProviderManager;
  aiProcessManager: AIProcessManager;
  entityEmbeddingService: EntityEmbeddingService;
  kgIntelligenceService: IntelligenceServiceFacade;
  repositoryManager: RepositoryManager;
  llmRegistry: LLMProviderRegistry | null;
}> {
  const {
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    htmlParserService,
    structuredOutputValidator,
  } = dependencies;

  const transformersService = new TransformersService(db, {
    useLocalModels: true,
    embeddingModel: 'Xenova/all-MiniLM-L6-v2',
    textModel: 'onnx-community/gemma-3-1b-it-ONNX',
    cacheModels: true,
    modelsPath: path.join(app.getPath('userData'), 'models'),
  });
  await transformersService.initialize();
  logger.info('TransformersService initialized with Gemma-3-1B-IT model');

  // Initialize AIProviderManager for provider abstraction.
  // Mode is read from `ai.mode` settings during initialize(); preferredProvider
  // is only used as a legacy fallback if the setting is missing.
  // modelsPath must match the directory IPC handlers probe for "installed"
  // status (see getTextModelPath in aiProviderHandlers.ts).
  const aiProviderManager = new AIProviderManager(
    db,
    {
      preferredProvider: 'auto',
      enableFallback: true,
      modelsPath: path.join(app.getPath('userData'), 'models'),
    },
    dependencies.kgSettingsService
  );
  await aiProviderManager.initialize();
  logger.info(
    '✓ AIProviderManager initialized (mode-aware; embeddings always local)'
  );
  logger.info(`✓ Active AI provider: ${aiProviderManager.getActiveProvider()}`);

  // Initialize LLMProviderRegistry (ADDITIVE — does not affect AIProviderManager)
  // Created after AIProviderManager per story 29-1 Task 5.2
  // Wrapped in try-catch: failure degrades gracefully (no cloud LLM, app still works)
  let llmRegistry: LLMProviderRegistry | null = null;
  try {
    llmRegistry = new LLMProviderRegistry(
      dependencies.secureConfigService,
      dependencies.consentService,
      dependencies.kgSettingsService
    );
    await llmRegistry.initialize();
    const availableTiers = await llmRegistry.getAvailableTiers();
    logger.info('✓ LLMProviderRegistry initialized', {
      tiers: availableTiers,
      hasTiers: availableTiers.length > 0,
    });
  } catch (error) {
    logger.warn(
      'LLMProviderRegistry initialization failed — cloud LLM providers unavailable',
      {
        error: error instanceof Error ? error.message : 'Unknown error',
      }
    );
    llmRegistry = null;
  }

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
  const repositoryManager = new RepositoryManager(db);
  await repositoryManager.initialize();
  logger.info('RepositoryManager initialized');

  const vectorRepository = repositoryManager.getVectorRepository();
  const entityRepository = repositoryManager.getEntityRepository();

  const entityEmbeddingService = await initializeEmbeddingPipeline(db, {
    transformersService,
    entityRepository,
    vectorRepository,
    kgEntityService,
  });

  // Initialize IntelligenceServiceFacade
  const kgIntelligenceService = new IntelligenceServiceFacade(
    db,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    aiProviderManager,
    htmlParserService,
    structuredOutputValidator,
    undefined, // suggestionService
    undefined, // auditLogService
    entityRepository,
    {
      llmRegistry: llmRegistry ?? undefined,
      settingsService: dependencies.kgSettingsService,
    }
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
    llmRegistry,
  };
}

/**
 * Build the embedding pipeline: provider → service → wired listeners → backfill.
 */
async function initializeEmbeddingPipeline(
  db: IDatabaseAccess,
  deps: {
    transformersService: TransformersService;
    entityRepository: IEntityRepository;
    vectorRepository: IVectorRepository | null;
    kgEntityService: EntityService;
  }
): Promise<EntityEmbeddingService> {
  const {
    transformersService,
    entityRepository,
    vectorRepository,
    kgEntityService,
  } = deps;

  // Initialize EntityEmbeddingService with a TransformersEmbeddingProvider
  // adapter wrapping TransformersService (Story 45.2 — provider abstraction).
  // Future epics can swap in OllamaEmbeddingProvider per Story 2.4 fallback chain.
  const embeddingProvider = new TransformersEmbeddingProvider(
    transformersService
  );
  const entityEmbeddingService = new EntityEmbeddingService(
    db,
    embeddingProvider,
    vectorRepository ?? undefined,
    entityRepository
  );
  await entityEmbeddingService.initialize();
  logger.info(
    'EntityEmbeddingService initialized' +
      (vectorRepository ? ' with vector search support' : '')
  );

  // Story 45.3 — wire EntityEmbeddingService as a listener on EntityServiceFacade
  // events. Single integration point that activates the
  // event → queue → provider → embedding-write pipeline (Stories 45.1 + 45.2).
  // Until this call, every entity create/update event emitted into the void.
  entityEmbeddingService.registerEntityEventListeners(kgEntityService);
  logger.info(
    'EntityEmbeddingService subscribed to EntityServiceFacade events (created, updated)'
  );

  // Story 45.5 — backfill embeddings for existing Contact/Company entities
  // that were created before Story 45.3's pipeline existed. Fire-and-forget;
  // the backfill yields between chunks and uses 'low' priority so foreground
  // create/update events from EntityServiceFacade always win the queue.
  // Idempotent across restarts via embedding_status filter in
  // EntityRepository.findWithoutEmbeddings.
  const backfill = new EmbeddingBackfillService(
    entityRepository,
    entityEmbeddingService
  );
  void backfill.backfillAll().catch((error) => {
    logger.warn('Embedding backfill failed', {
      error: error instanceof Error ? error.message : String(error),
    });
  });
  logger.info(
    'Embedding backfill scheduled (Contact + Company entities lacking an embedding)'
  );

  return entityEmbeddingService;
}
