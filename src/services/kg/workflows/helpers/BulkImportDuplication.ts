// SPDX-License-Identifier: EUPL-1.2
/**
 * Bulk Import Duplication Helper
 * Handles duplicate detection logic for bulk import operations
 */

import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { Entity } from '../../EntityService.types';
import type { BulkImportItem } from './types';
import {
  ImportContactMatcher,
  ImportContactPoolError,
  importUpdatedContact,
  type ImportContactMatcherDeps,
} from './ImportContactMatcher';
import { logger } from '../../../../utils/logger';

/**
 * Legacy similarity floor of the SearchService fallback, used only when the
 * canonical matcher is not wired (unit tests that build the service bare).
 */
const DEFAULT_CONTACT_DUPLICATE_THRESHOLD = 0.7;

/**
 * The duplicate check of ONE import run (DW-1294). The CSV preview and the
 * commit each start one, so both go through the same matcher; the commit
 * reports the contacts it writes so later rows of the file match them.
 */
export interface ImportDuplicateRun {
  findDuplicate(
    item: BulkImportItem,
    threshold?: number
  ): Promise<ServiceResult<Entity | null>>;
  /** A contact this run created (see `importRowContact`). */
  remember(entity: Entity): void;
  /**
   * A contact an update-mode row of this run wrote onto (DW-1305): indexed
   * as the row leaves it (`importUpdatedContact`). Returns the undo for a
   * rolled-back batch.
   */
  rememberUpdated(match: Entity, item: BulkImportItem): () => void;
  /** A contact of a rolled-back batch. */
  forget(id: string): void;
}

const noUndo = (): void => undefined;

export class BulkImportDuplication {
  private contactMatching: ImportContactMatcherDeps | null = null;

  constructor(private readonly searchService: any) {}

  /**
   * Wire the canonical contact matcher (production composition root).
   * Without it, contacts fall back to the legacy SearchService search.
   */
  setContactMatching(deps: ImportContactMatcherDeps): void {
    this.contactMatching = deps;
  }

  /**
   * Start one run: its contact index lives as long as the run. Its
   * `findDuplicate` throws `ImportContactPoolError` when the contact pool
   * cannot be read; the caller fails the run. `update`: the run writes each
   * row onto the contact it matches (`duplicate_handling: 'update'`), which
   * lets a changed phone match by email (DW-1305).
   */
  startRun(mode: { update?: boolean } = {}): ImportDuplicateRun {
    const update = mode.update === true;
    const matcher = this.contactMatching
      ? new ImportContactMatcher(this.contactMatching)
      : null;
    if (!matcher) {
      logger.warn(
        'BulkImportDuplication: canonical contact matcher not wired; using the legacy search'
      );
    }
    return {
      findDuplicate: (item, threshold) =>
        item.entity_type === 'Contact' && matcher
          ? this.findWithMatcher(matcher, item, update)
          : this.findDuplicate(item, threshold),
      remember: (entity) => matcher?.remember(entity),
      rememberUpdated: (match, item) =>
        matcher?.rememberUpdated(importUpdatedContact(match, item)) ?? noUndo,
      forget: (id) => matcher?.forget(id),
    };
  }

  private async findWithMatcher(
    matcher: ImportContactMatcher,
    item: BulkImportItem,
    update: boolean
  ): Promise<ServiceResult<Entity | null>> {
    try {
      const data = await matcher.findDuplicate(item.data, item.source, {
        update,
      });
      return { success: true, data };
    } catch (error) {
      // No pool, no check for any row: the run fails (DW-1300 review). A
      // failure of one row's lookup stays a per-row result.
      if (error instanceof ImportContactPoolError) throw error;
      return { success: false, error: (error as Error).message, data: null };
    }
  }

  /**
   * Legacy single-item check (no run): SearchService for contacts.
   *
   * @param threshold - contact similarity floor; defaults to 0.7.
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

  /** Legacy contact search (SearchService similarity). */
  private async findDuplicateContact(
    data: Record<string, any>,
    threshold: number
  ): Promise<ServiceResult<Entity | null>> {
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
