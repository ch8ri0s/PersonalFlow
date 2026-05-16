// SPDX-License-Identifier: EUPL-1.2
/**
 * Health check for embedding services
 */

import type { IEmbeddingProvider } from './providers/IEmbeddingProvider';
import type { IVectorRepository } from '../../../repositories/interfaces/IVectorRepository';
import type { IEntityRepository } from '../../../repositories/interfaces/IEntityRepository';

export async function performHealthCheck(
  provider: IEmbeddingProvider | undefined,
  vectorRepository: IVectorRepository | undefined,
  entityRepository: IEntityRepository | undefined
): Promise<{
  available: boolean;
  transformersHealthy: boolean;
  vectorRepoHealthy: boolean;
  entityRepoHealthy: boolean;
  modelLoaded: boolean;
  details: string;
}> {
  const health = {
    available: false,
    transformersHealthy: false,
    vectorRepoHealthy: false,
    entityRepoHealthy: false,
    modelLoaded: false,
    details: '',
  };

  if (!provider || !vectorRepository) {
    health.details =
      'Missing required services (EmbeddingProvider or VectorRepository)';
    return health;
  }

  try {
    await provider.generateEmbedding('health check test');
    health.transformersHealthy = true;
    health.modelLoaded = true;
  } catch (error) {
    health.details = `EmbeddingProvider error: ${(error as Error).message}`;
    return health;
  }

  try {
    const testBuffer = new Float32Array(384);
    await vectorRepository.searchSimilar(testBuffer, {
      distanceThreshold: 0.9,
      limit: 1,
    });
    health.vectorRepoHealthy = true;
  } catch (error) {
    health.details = `VectorRepository unhealthy: ${(error as Error).message}`;
    return health;
  }

  if (entityRepository) {
    try {
      await entityRepository.getEmbeddingMetrics();
      health.entityRepoHealthy = true;
    } catch (error) {
      health.details = `EntityRepository unhealthy: ${(error as Error).message}`;
      return health;
    }
  } else {
    health.entityRepoHealthy = false;
    health.details = 'EntityRepository not available (using fallback mode)';
  }

  health.available = true;
  health.details = 'All systems operational';
  return health;
}
