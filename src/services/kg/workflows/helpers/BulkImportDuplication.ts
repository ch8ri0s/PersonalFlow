// SPDX-License-Identifier: EUPL-1.2
/**
 * Bulk Import Duplication Helper
 * Handles duplicate detection logic for bulk import operations
 */

import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { Entity } from '../../EntityService.types';
import type { BulkImportItem } from './types';
import type { DeduplicationService } from '../deduplication/DeduplicationService';

/** The threshold CSV import has always used (kept when none is passed). */
const DEFAULT_CONTACT_DUPLICATE_THRESHOLD = 0.7;

export class BulkImportDuplication {
  private readonly deduplicationService?: DeduplicationService;

  constructor(
    private readonly searchService: any,
    deduplicationService?: DeduplicationService
  ) {
    this.deduplicationService = deduplicationService;
  }

  /**
   * Find duplicate entity for deduplication.
   *
   * @param threshold - contact similarity floor; defaults to 0.7 (CSV).
   */
  async findDuplicate(
    item: BulkImportItem,
    threshold: number = DEFAULT_CONTACT_DUPLICATE_THRESHOLD
  ): Promise<ServiceResult<Entity | null>> {
    try {
      switch (item.entity_type) {
        case 'Contact':
          return await this.findDuplicateContact(item.data, threshold);
        case 'Company':
          return await this.findDuplicateCompany(item.data);
        case 'Email':
          return await this.findDuplicateEmail(item.data);
        default:
          return { success: true, data: null };
      }
    } catch (error) {
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  }

  /**
   * Find duplicate contact
   */
  private async findDuplicateContact(
    data: Record<string, any>,
    threshold: number
  ): Promise<ServiceResult<Entity | null>> {
    // Prefer DeduplicationService canonical pipeline when available
    if (this.deduplicationService) {
      const entity: Entity = {
        id: '',
        type: 'Contact',
        name: `${data.first_name || ''} ${data.last_name || ''}`.trim(),
        properties: {
          first_name: data.first_name,
          last_name: data.last_name,
          email: data.email,
        },
        confidence: 1,
        is_current: 1,
        deleted_at: null,
      };

      const flatResult = await this.deduplicationService.findDuplicatesFlat(
        entity,
        { threshold, entityType: 'Contact', maxCandidates: 1 }
      );

      if (flatResult.success && flatResult.data && flatResult.data.length > 0) {
        return { success: true, data: flatResult.data[0] };
      }

      return { success: true, data: null };
    }

    // Fallback: legacy SearchService path
    const duplicateResult = await this.searchService.findDuplicates({
      entity_type: 'Contact',
      properties: {
        first_name: data.first_name,
        last_name: data.last_name,
        email: data.email,
      },
      similarity_threshold: threshold,
      max_results: 1,
    });

    if (
      duplicateResult.success &&
      duplicateResult.data &&
      duplicateResult.data.length > 0
    ) {
      // Extract entity from search result (format: { entity, similarity })
      return { success: true, data: duplicateResult.data[0].entity };
    }

    return { success: true, data: null };
  }

  /**
   * Find duplicate company
   */
  private async findDuplicateCompany(
    data: Record<string, any>
  ): Promise<ServiceResult<Entity | null>> {
    if (data.name) {
      const searchResult = await this.searchService.searchByName(
        data.name,
        'Company'
      );
      if (
        searchResult.success &&
        searchResult.data &&
        searchResult.data.length > 0
      ) {
        return { success: true, data: searchResult.data[0] };
      }
    }

    return { success: true, data: null };
  }

  /**
   * Find duplicate email
   */
  private async findDuplicateEmail(
    data: Record<string, any>
  ): Promise<ServiceResult<Entity | null>> {
    if (data.address) {
      const searchResult = await this.searchService.findByEmail(data.address);
      if (
        searchResult.success &&
        searchResult.data &&
        searchResult.data.length > 0
      ) {
        return { success: true, data: searchResult.data[0] };
      }
    }

    return { success: true, data: null };
  }
}
