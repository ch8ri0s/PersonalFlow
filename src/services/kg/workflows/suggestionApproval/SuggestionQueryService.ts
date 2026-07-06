// SPDX-License-Identifier: EUPL-1.2
/**
 * Suggestion query sub-service — passes through to the repo for
 * read-only listing/lookup and lightweight create-and-map.
 *
 * Phase 2.9 split. Replaces the legacy bracket-notation private-method
 * access (`repo['toEntity'](row)`) with a direct import of the
 * canonical mapper from `aiSuggestion/AISuggestionMapper`, removing
 * the silent-TypeError trap captured in memory
 * `feedback_facade-private-bracket-access.md`.
 */

import {
  AISuggestionRepository,
  type AISuggestion,
  type CreateSuggestionInput,
  type SuggestionQueryOptions,
} from '../../../../repositories/AISuggestionRepository';
import { aiSuggestionRowToEntity } from '../../../../repositories/aiSuggestion/AISuggestionMapper';
import { safeExecute } from '../../../../utils/modernErrorHandling';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';

const SERVICE_NAME = 'SuggestionApprovalService';

export class SuggestionQueryService {
  constructor(private readonly suggestionRepo: AISuggestionRepository) {}

  /**
   * Create a new suggestion (stage AI extraction result)
   */
  async createSuggestion(
    input: CreateSuggestionInput
  ): Promise<ServiceResult<AISuggestion>> {
    return safeExecute(
      async () => {
        const row = await this.suggestionRepo.create(input);
        return aiSuggestionRowToEntity(row);
      },
      {
        service: SERVICE_NAME,
        operation: 'createSuggestion',
      }
    );
  }

  /**
   * Create multiple suggestions (batch)
   */
  async createSuggestions(
    inputs: CreateSuggestionInput[]
  ): Promise<ServiceResult<AISuggestion[]>> {
    return safeExecute(
      async () => {
        const rows = await this.suggestionRepo.createMany(inputs);
        return rows.map(aiSuggestionRowToEntity);
      },
      {
        service: SERVICE_NAME,
        operation: 'createSuggestions',
      }
    );
  }

  /**
   * Get a suggestion by ID
   */
  async getSuggestion(id: string): Promise<ServiceResult<AISuggestion | null>> {
    return safeExecute(
      async () => {
        return this.suggestionRepo.findByIdAsEntity(id);
      },
      {
        service: SERVICE_NAME,
        operation: 'getSuggestion',
      }
    );
  }

  /**
   * Get pending suggestions
   */
  async getPendingSuggestions(
    limit = 50
  ): Promise<ServiceResult<AISuggestion[]>> {
    return safeExecute(
      async () => {
        return this.suggestionRepo.findPending(limit);
      },
      {
        service: SERVICE_NAME,
        operation: 'getPendingSuggestions',
      }
    );
  }

  /**
   * Query suggestions with filters
   */
  async querySuggestions(
    options: SuggestionQueryOptions
  ): Promise<ServiceResult<AISuggestion[]>> {
    return safeExecute(
      async () => {
        return this.suggestionRepo.findWithOptions(options);
      },
      {
        service: SERVICE_NAME,
        operation: 'querySuggestions',
      }
    );
  }
}
