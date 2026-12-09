// SPDX-License-Identifier: EUPL-1.2
/**
 * Intelligence Services Initialization
 * AI, embeddings, and intelligence services
 */

import { app } from 'electron';
import path from 'node:path';
import { logger } from '../../utils/logger';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { EntityService } from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';
import { SearchServiceFacade } from '../../services/kg/SearchServiceFacade';
import { TransformersService } from '../../services/kg/TransformersService';
import { HTMLParserService } from '../../services/kg/HTMLParserService';
import { StructuredOutputValidator } from '../../services/kg/StructuredOutputValidator';
import { EntityEmbeddingService } from '../../services/kg/EntityEmbeddingService';
import { TransformersEmbeddingProvider } from '../../services/kg/embedding/providers/TransformersEmbeddingProvider';
import { EmbeddingBackfillService } from '../../services/kg/embedding/EmbeddingBackfillService';
import type { RepositoryManager } from '../../repositories/RepositoryManager';
import { AIProviderManager } from '../../services/ai/AIProviderManager';
import { IntelligenceServiceFacade } from '../../services/kg/IntelligenceServiceFacade';
import { LLMProviderRegistry } from '../../services/ai/LLMProviderRegistry';
import { broadcastLocalAIStatusChanged } from '../main/localAIStatusBroadcast';
import type { GraphChangePort } from '../../services/kg/graphChange/GraphChangePort';
import type { IEntityRepository } from '../../repositories/interfaces/IEntityRepository';
import type { IVectorRepository } from '../../repositories/interfaces/IVectorRepository';
import {
  DEFAULT_EMBEDDING_MODEL,
  DEFAULT_TEXT_MODEL,
  spawnIsolatedInferenceForUserData,
} from '../aiProcess/createElectronAIProcess';

/**
 * Initialize AI and intelligence services
 */
export async function initializeIntelligenceServices(
  db: IDatabaseAccess,
  dependencies: {
    repositoryManager: RepositoryManager;
    kgEntityService: EntityService;
    kgRelationshipService: RelationshipService;
    kgSearchService: SearchService;
    htmlParserService: HTMLParserService;
    structuredOutputValidator: StructuredOutputValidator;
    kgSettingsService: import('../../services/kg/SettingsService').SettingsService;
    /** AD-28: announces gap dispositions and career-backfill writes. */
    graphChangePort?: GraphChangePort;
  }
): Promise<{
  transformersService: TransformersService;
  aiProviderManager: AIProviderManager;
  entityEmbeddingService: EntityEmbeddingService;
  kgIntelligenceService: IntelligenceServiceFacade;
  llmRegistry: LLMProviderRegistry;
}> {
  const {
    repositoryManager,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    htmlParserService,
    structuredOutputValidator,
  } = dependencies;

  const modelsPath = path.join(app.getPath('userData'), 'models');
  const embeddingModel = DEFAULT_EMBEDDING_MODEL;
  const textModel = DEFAULT_TEXT_MODEL;

  const isolatedInference = await spawnIsolatedInferenceForUserData(
    app.getPath('userData')
  );

  const transformersService = new TransformersService(
    db,
    {
      useLocalModels: true,
      embeddingModel,
      textModel,
      cacheModels: true,
      modelsPath,
    },
    isolatedInference ?? undefined
  );
  await transformersService.initialize();
  logger.info('TransformersService initialized with Gemma-3-1B-IT model');

  // AIProviderManager is the single generation port (AD-29): generation goes
  // to Ollama (model from `ai.model`), embeddings stay on Transformers.js.
  // initialize() never throws on an absent Ollama.
  // modelsPath must match the directory IPC handlers probe for "installed"
  // status (see getTextModelPath in aiProviderHandlers.ts).
  const aiProviderManager = new AIProviderManager(
    db,
    {
      preferredProvider: 'auto',
      enableFallback: true,
      modelsPath,
      isolatedInference: isolatedInference ?? undefined,
    },
    dependencies.kgSettingsService
  );
  // Story 91.2: every local AI status change reaches the main window.
  aiProviderManager.onLocalAIStatusChange(broadcastLocalAIStatusChanged);
  await aiProviderManager.initialize();
  logger.info(
    '✓ AIProviderManager initialized (generation on Ollama; embeddings always local)'
  );

  // LLMProviderRegistry is a stateless delegate over the port (AD-29): no
  // client, cache, default model or setting of its own, so building it
  // cannot fail.
  const llmRegistry = new LLMProviderRegistry(aiProviderManager);

  const vectorRepository = repositoryManager.getVectorRepository();
  const entityRepository = repositoryManager.getEntityRepository();

  // Story 91.3: the search facade is built in core-services before the
  // embeddings stack exists; without this, semantic search (palette and the
  // hybrid vector lane) never ran vectors in production and answered [].
  // The services bag types it as the structural SearchService (a leaf
  // contract), so narrow to the facade rather than cast blindly.
  if (kgSearchService instanceof SearchServiceFacade) {
    kgSearchService.setSemanticDependencies(
      transformersService,
      vectorRepository ?? undefined
    );
  } else {
    logger.warn(
      'Semantic search not wired: kgSearchService is not a SearchServiceFacade'
    );
  }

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
      llmRegistry,
      settingsService: dependencies.kgSettingsService,
      graphChangePort: dependencies.graphChangePort,
    }
  );
  await kgIntelligenceService.initialize();
  logger.info('✓ IntelligenceServiceFacade initialized with AIProviderManager');
  logger.info(
    '✓ IntelligenceService refactoring complete: 1 monolithic → 5 specialized services'
  );
  logger.info(
    '✓ AI provider abstraction active: generation via Ollama, embeddings via Transformers.js'
  );

  return {
    transformersService,
    aiProviderManager,
    entityEmbeddingService,
    kgIntelligenceService,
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
