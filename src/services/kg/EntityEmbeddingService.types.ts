// SPDX-License-Identifier: EUPL-1.2
/** Type definitions for EntityEmbeddingService */

import type { EntityType } from './EntityService.types';

export interface EmbeddingGenerationOptions {
  entityId: string;
  entityType: EntityType;
  text: string;
  priority?: 'high' | 'normal' | 'low';
}
export interface EmbeddingGenerationResult {
  entityId: string;
  success: boolean;
  embeddingGenerated: boolean;
  error?: string;
}
export interface QueuedEmbeddingItem {
  id: string;
  entityId: string;
  entityType: EntityType;
  text: string;
  priority: 'high' | 'normal' | 'low';
  attempts: number;
  maxAttempts: number;
  lastAttemptAt?: Date;
  queuedAt: Date;
  processingStartedAt?: Date;
}
export interface QueueConfig {
  maxConcurrency: number;
  maxRetries: number;
  rateLimitPerSecond: number;
  retryDelayMs: number;
  retryBackoffMultiplier: number;
}
