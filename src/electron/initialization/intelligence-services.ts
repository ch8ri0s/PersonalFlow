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
import type { IntelligenceService } from '../../services/kg/IntelligenceService.types';

import { TransformersService } from '../../services/kg/TransformersService';
import { HTMLParserService } from '../../services/kg/HTMLParserService';
import { StructuredOutputValidator } from '../../services/kg/StructuredOutputValidator';
import { EntityEmbeddingService } from '../../services/kg/EntityEmbeddingService';
import { RepositoryManager } from '../../repositories/RepositoryManager';
import { AIProviderManager } from '../../services/ai/AIProviderManager';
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
  entityEmbeddingService: EntityEmbeddingService;
  kgIntelligenceService: IntelligenceService;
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
    textModel: 'Xenova/flan-t5-base',
    cacheModels: true,
    modelsPath: path.join(app.getPath('userData'), 'models'),
  });
  await transformersService.initialize();
  logger.info(
    'TransformersService initialized with upgraded Flan-T5-base model'
  );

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
    structuredOutputValidator
  ) as unknown as IntelligenceService;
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
    entityEmbeddingService,
    kgIntelligenceService,
    repositoryManager,
  };
}
