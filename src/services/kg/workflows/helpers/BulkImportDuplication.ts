// SPDX-License-Identifier: EUPL-1.2
/**
 * Bulk Import Duplication Helper
 * Handles duplicate detection logic for bulk import operations
 */

import type { ServiceResult } from '../../../../types/services';
import type { Entity } from '../../EntityService.types';
import type { BulkImportItem } from './types';

// TODO(A3.1): migrate to DeduplicationService.
// Currently depends on DuplicateSearchService API (searchService.findDuplicates)
// which returns flat SearchResult[]. DeduplicationService returns clustered groups —
// need an adapter or a flat-result wrapper before migrating.
export class BulkImportDuplication {
  constructor(private searchService: any) {}

  /**
   * Find duplicate entity for deduplication
   */
  async findDuplicate(
    item: BulkImportItem
  ): Promise<ServiceResult<Entity | null>> {
    try {
      switch (item.entity_type) {
        case 'Contact':
          return await this.findDuplicateContact(item.data);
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
    data: Record<string, any>
  ): Promise<ServiceResult<Entity | null>> {
    // Use findDuplicates from SearchService which searches Contact entities by properties
    const duplicateResult = await this.searchService.findDuplicates({
      entity_type: 'Contact',
      properties: {
        first_name: data.first_name,
        last_name: data.last_name,
        email: data.email,
      },
      similarity_threshold: 0.7,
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
