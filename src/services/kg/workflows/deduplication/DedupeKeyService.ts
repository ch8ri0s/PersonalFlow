// SPDX-License-Identifier: EUPL-1.2
/**
 * DedupeKeyService - Hash-based deduplication key operations
 *
 * Provides O(1) exact-match duplicate detection using SHA-256 hash keys.
 * Integrates with the existing deduplication pipeline as "Stage 0".
 *
 * @module deduplication/DedupeKeyService
 * @see specs/008-golden-record-hash/spec.md
 */

import { DatabaseService } from '../../../BaseService';
import type {
  ServiceResult,
  DatabaseService as DatabaseServiceType,
} from '../../../../types/services';
import type { Entity } from '../../../../types/kg';
import { logger } from '../../../../utils/logger';
import { sqliteToBool } from '../../../../utils/sqliteBooleans';
import {
  generatePrimaryDedupeKey,
  generateDedupeKeys,
  generateDedupeKey,
} from '../../../../utils/hashUtils';
import {
  EmailNormalizer,
  PhoneNormalizer,
} from '../../../../shared/matching/normalize';
import { normalizeLinkedInUrlOrNull } from '../../../../shared/linkedin/normalizeUrl';
import type {
  DedupeKeySet,
  DedupeMatchResult,
  DedupeMatchType,
  GenerateKeysInput,
  FindMatchesInput,
} from './interfaces';

/**
 * The only two JSON paths ever interpolated into `queryByScalarKey`'s SQL.
 * Typing the parameter as this union makes any other string a compile error,
 * so an arbitrary path can never reach the query.
 */
type DedupeScalarKeyPath =
  | '$.dedupe_keys.primary_key'
  | '$.dedupe_keys.linkedin_url_key';

const MATCH_CONFIDENCE = { EXACT: 1.0, PARTIAL: 0.8, NONE: 0 };
const DEFAULT_MATCH_LIMIT = 100;
const DEFAULT_MIGRATION_BATCH_SIZE = 100;

/**
 * DedupeKeyService - Hash-based deduplication key management
 */
export class DedupeKeyService extends DatabaseService {
  private readonly emailNormalizer: EmailNormalizer;
  private readonly phoneNormalizer: PhoneNormalizer;

  constructor(db: DatabaseServiceType) {
    super('DedupeKeyService', db);
    this.emailNormalizer = new EmailNormalizer();
    this.phoneNormalizer = new PhoneNormalizer();
  }

  protected async initializeService(): Promise<void> {
    logger.info('DedupeKeyService initialized');
  }

  // ============================================================================
  // Key Generation
  // ============================================================================

  /**
   * Generate dedupe keys from normalized email/phone values
   */
  generateKeys(input: GenerateKeysInput): ServiceResult<DedupeKeySet> {
    try {
      const { normalizedEmails, normalizedPhones, primaryEmail, primaryPhone } =
        this.normalizeInputs(input);

      const keySet: DedupeKeySet = {
        primary_key: generatePrimaryDedupeKey(primaryEmail, primaryPhone),
        email_keys: generateDedupeKeys(normalizedEmails),
        phone_keys: generateDedupeKeys(normalizedPhones),
        linkedin_url_key: this.generateLinkedinUrlKey(input.linkedinUrl),
        generated_at: new Date().toISOString(),
      };

      return { success: true, data: keySet, message: 'Dedupe keys generated' };
    } catch (error) {
      return this.handleGenerateKeysError(error);
    }
  }

  private normalizeInputs(input: GenerateKeysInput) {
    const primaryEmail = input.primaryEmail
      ? this.emailNormalizer.normalize(input.primaryEmail)
      : '';
    const primaryPhone = input.primaryPhone
      ? this.phoneNormalizer.normalize(input.primaryPhone)
      : '';

    const normalizedEmails = input.allEmails
      ? this.emailNormalizer.normalizeAllUnique(input.allEmails)
      : primaryEmail
        ? [primaryEmail]
        : [];

    const normalizedPhones = input.allPhones
      ? this.phoneNormalizer.normalizeAllUnique(input.allPhones)
      : primaryPhone
        ? [primaryPhone]
        : [];

    return { normalizedEmails, normalizedPhones, primaryEmail, primaryPhone };
  }

  /**
   * Compute the LinkedIn URL dedupe key from the Story 50.1 canonical form.
   * Returns '' when the input is missing or not a valid profile URL, so a
   * non-profile URL never produces a false identity key.
   */
  private generateLinkedinUrlKey(linkedinUrl?: string): string {
    const canonical = linkedinUrl
      ? normalizeLinkedInUrlOrNull(linkedinUrl)
      : null;
    return canonical ? generateDedupeKey(canonical) : '';
  }

  private handleGenerateKeysError(error: unknown): ServiceResult<DedupeKeySet> {
    const msg = error instanceof Error ? error.message : String(error);
    logger.error('Failed to generate dedupe keys:', { error: msg });
    return {
      success: false,
      error: `Failed to generate dedupe keys: ${msg}`,
      code: 500,
    };
  }

  // ============================================================================
  // Match Finding
  // ============================================================================

  findMatchesByPrimaryKey(
    primaryKey: string,
    excludeEntityId?: string,
    limit = DEFAULT_MATCH_LIMIT
  ): string[] {
    if (!primaryKey) return [];
    this.ensureInitializedSync();
    return this.queryByScalarKey(
      '$.dedupe_keys.primary_key',
      primaryKey,
      excludeEntityId,
      limit
    );
  }

  findMatchesByLinkedinUrlKey(
    linkedinUrlKey: string,
    excludeEntityId?: string,
    limit = DEFAULT_MATCH_LIMIT
  ): string[] {
    if (!linkedinUrlKey) return [];
    this.ensureInitializedSync();
    return this.queryByScalarKey(
      '$.dedupe_keys.linkedin_url_key',
      linkedinUrlKey,
      excludeEntityId,
      limit
    );
  }

  /**
   * Query Contacts by an exact scalar dedupe key. `jsonPath` is always a
   * hardcoded constant (primary_key / linkedin_url_key) — never user input.
   */
  private queryByScalarKey(
    jsonPath: DedupeScalarKeyPath,
    key: string,
    excludeEntityId?: string,
    limit = DEFAULT_MATCH_LIMIT
  ): string[] {
    const sql = `
      SELECT id FROM entities
      WHERE type = 'Contact' AND is_current = 1
        AND json_extract(properties, '${jsonPath}') = ?
        ${excludeEntityId ? 'AND id != ?' : ''}
      LIMIT ?
    `;
    const params = excludeEntityId
      ? [key, excludeEntityId, limit]
      : [key, limit];
    return this.executeQuery<{ id: string }>(sql, params).map((r) => r.id);
  }

  findMatchesByEmailKey(
    emailKey: string,
    excludeEntityId?: string,
    limit = DEFAULT_MATCH_LIMIT
  ): string[] {
    if (!emailKey) return [];
    this.ensureInitializedSync();
    return this.queryByArrayKey('email_keys', emailKey, excludeEntityId, limit);
  }

  findMatchesByPhoneKey(
    phoneKey: string,
    excludeEntityId?: string,
    limit = DEFAULT_MATCH_LIMIT
  ): string[] {
    if (!phoneKey) return [];
    this.ensureInitializedSync();
    return this.queryByArrayKey('phone_keys', phoneKey, excludeEntityId, limit);
  }

  private queryByArrayKey(
    keyType: string,
    key: string,
    excludeEntityId?: string,
    limit = DEFAULT_MATCH_LIMIT
  ): string[] {
    const sql = `
      SELECT DISTINCT e.id FROM entities e, json_each(json_extract(e.properties, '$.dedupe_keys.${keyType}')) AS k
      WHERE e.type = 'Contact' AND e.is_current = 1 AND k.value = ?
        ${excludeEntityId ? 'AND e.id != ?' : ''}
      LIMIT ?
    `;
    const params = excludeEntityId
      ? [key, excludeEntityId, limit]
      : [key, limit];
    return this.executeQuery<{ id: string }>(sql, params).map((r) => r.id);
  }

  /**
   * Find all entities matching the given dedupe keys
   */
  async findMatches(
    input: FindMatchesInput
  ): Promise<ServiceResult<DedupeMatchResult>> {
    const initResult = await this.ensureInitialized();
    if (!initResult.success) {
      return {
        success: false,
        error: initResult.error || 'Not initialized',
        code: 500,
      };
    }

    try {
      const { keys, excludeEntityId, limit = DEFAULT_MATCH_LIMIT } = input;
      return this.performMatchLookup(keys, excludeEntityId, limit);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.error('Failed to find matches:', { error: msg });
      return {
        success: false,
        error: `Failed to find matches: ${msg}`,
        code: 500,
      };
    }
  }

  private performMatchLookup(
    keys: DedupeKeySet,
    excludeEntityId?: string,
    limit = DEFAULT_MATCH_LIMIT
  ): ServiceResult<DedupeMatchResult> {
    // Check LinkedIn URL key FIRST — the strongest single identity signal
    // (two people almost never share a profile URL). Exact, high confidence.
    if (keys.linkedin_url_key) {
      const matches = this.findMatchesByLinkedinUrlKey(
        keys.linkedin_url_key,
        excludeEntityId,
        limit
      );
      if (matches.length > 0) {
        return this.buildMatchResult(
          'exact',
          matches,
          'linkedin_url',
          MATCH_CONFIDENCE.EXACT
        );
      }
    }

    // Check primary key (exact match)
    if (keys.primary_key) {
      const matches = this.findMatchesByPrimaryKey(
        keys.primary_key,
        excludeEntityId,
        limit
      );
      if (matches.length > 0) {
        return this.buildMatchResult(
          'exact',
          matches,
          'primary',
          MATCH_CONFIDENCE.EXACT
        );
      }
    }

    // Check email keys (partial match)
    const emailMatches = this.findMatchesByKeys(
      keys.email_keys,
      'email',
      excludeEntityId,
      limit
    );
    if (emailMatches.length > 0) {
      return this.buildMatchResult(
        'email_only',
        emailMatches,
        'email',
        MATCH_CONFIDENCE.PARTIAL
      );
    }

    // Check phone keys (partial match)
    const phoneMatches = this.findMatchesByKeys(
      keys.phone_keys,
      'phone',
      excludeEntityId,
      limit
    );
    if (phoneMatches.length > 0) {
      return this.buildMatchResult(
        'phone_only',
        phoneMatches,
        'phone',
        MATCH_CONFIDENCE.PARTIAL
      );
    }

    return this.buildMatchResult('none', [], null, MATCH_CONFIDENCE.NONE);
  }

  private findMatchesByKeys(
    keys: string[],
    type: 'email' | 'phone',
    excludeEntityId?: string,
    limit = DEFAULT_MATCH_LIMIT
  ): string[] {
    const matches: string[] = [];
    const finder =
      type === 'email'
        ? this.findMatchesByEmailKey.bind(this)
        : this.findMatchesByPhoneKey.bind(this);

    for (const key of keys) {
      const found = finder(key, excludeEntityId, limit - matches.length);
      for (const id of found) {
        if (!matches.includes(id)) matches.push(id);
      }
      if (matches.length >= limit) break;
    }
    return matches;
  }

  private buildMatchResult(
    matchType: DedupeMatchType,
    matchedEntityIds: string[],
    matchedKeyType: 'linkedin_url' | 'primary' | 'email' | 'phone' | null,
    confidence: number
  ): ServiceResult<DedupeMatchResult> {
    return {
      success: true,
      data: { matchType, matchedEntityIds, confidence, matchedKeyType },
      message:
        matchedEntityIds.length > 0
          ? `Found ${matchedEntityIds.length} match(es)`
          : 'No matches found',
    };
  }

  // ============================================================================
  // Key Persistence
  // ============================================================================

  async generateAndSaveKeys(
    entityId: string
  ): Promise<ServiceResult<DedupeKeySet>> {
    const initResult = await this.ensureInitialized();
    if (!initResult.success) {
      return {
        success: false,
        error: initResult.error || 'Not initialized',
        code: 500,
      };
    }

    try {
      const entity = await this.fetchEntityForUpdate(entityId);
      if (!entity) {
        return {
          success: false,
          error: `Entity not found: ${entityId}`,
          code: 404,
        };
      }

      const keysResult = this.generateKeysFromEntity(entity);
      if (!keysResult.success || !keysResult.data) {
        return {
          success: false,
          error: keysResult.error || 'Failed to generate keys',
          code: 500,
        };
      }

      const saveResult = await this.saveKeysToEntity(entityId, keysResult.data);
      if (!saveResult.success) {
        return {
          success: false,
          error: saveResult.error || 'Failed to save keys',
          code: 500,
        };
      }

      logger.debug('Dedupe keys saved', {
        entityId,
        keyCount: keysResult.data.email_keys.length,
      });
      return {
        success: true,
        data: keysResult.data,
        message: 'Dedupe keys saved',
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.error('Failed to generate and save keys:', {
        entityId,
        error: msg,
      });
      return {
        success: false,
        error: `Failed to save keys: ${msg}`,
        code: 500,
      };
    }
  }

  private generateKeysFromEntity(entity: Entity): ServiceResult<DedupeKeySet> {
    const props = entity.properties || {};
    const primaryEmail = props.email || props.primary_email || '';
    const primaryPhone = props.phone || props.primary_phone || '';
    const allEmails = [
      primaryEmail,
      ...(Array.isArray(props.emails) ? props.emails : []),
    ].filter(Boolean);
    const allPhones = [
      primaryPhone,
      ...(Array.isArray(props.phones) ? props.phones : []),
    ].filter(Boolean);
    const linkedinUrl =
      typeof props.linkedin_url === 'string' ? props.linkedin_url : '';

    return this.generateKeys({
      primaryEmail,
      primaryPhone,
      allEmails,
      allPhones,
      linkedinUrl,
    });
  }

  async regenerateKeys(entityId: string): Promise<ServiceResult<DedupeKeySet>> {
    return this.generateAndSaveKeys(entityId);
  }

  async hasKeys(entityId: string): Promise<ServiceResult<boolean>> {
    const initResult = await this.ensureInitialized();
    if (!initResult.success) {
      return {
        success: false,
        error: initResult.error || 'Not initialized',
        code: 500,
      };
    }

    try {
      const sql = `
        SELECT json_extract(properties, '$.dedupe_keys.generated_at') as generated_at
        FROM entities WHERE id = ? AND type = 'Contact' AND is_current = 1
      `;
      const row = this.executeQuerySingle<{ generated_at: string | null }>(
        sql,
        [entityId]
      );
      const has = !!(row && row.generated_at);
      return {
        success: true,
        data: has,
        message: has ? 'Has keys' : 'No keys',
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.error('Failed to check keys:', { entityId, error: msg });
      return {
        success: false,
        error: `Failed to check keys: ${msg}`,
        code: 500,
      };
    }
  }

  // ============================================================================
  // Migration
  // ============================================================================

  async migrateExistingContacts(
    batchSize = DEFAULT_MIGRATION_BATCH_SIZE
  ): Promise<
    ServiceResult<{ processed: number; failed: number; skipped: number }>
  > {
    const initResult = await this.ensureInitialized();
    if (!initResult.success) {
      return {
        success: false,
        error: initResult.error || 'Not initialized',
        code: 500,
      };
    }

    try {
      return await this.runMigration(batchSize);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.error('Migration failed:', { error: msg });
      return { success: false, error: `Migration failed: ${msg}`, code: 500 };
    }
  }

  private async runMigration(
    batchSize: number
  ): Promise<
    ServiceResult<{ processed: number; failed: number; skipped: number }>
  > {
    let processed = 0,
      failed = 0,
      skipped = 0,
      offset = 0;
    logger.info('Starting dedupe key migration');

    while (true) {
      const contactIds = this.fetchContactsWithoutKeys(batchSize, offset);
      if (contactIds.length === 0) break;

      const results = await this.processMigrationBatch(contactIds);
      processed += results.processed;
      failed += results.failed;
      skipped += results.skipped;
      offset += batchSize;

      if ((processed + failed + skipped) % 500 === 0) {
        logger.info('Migration progress', { processed, failed, skipped });
      }
    }

    logger.info('Migration completed', { processed, failed, skipped });
    return {
      success: true,
      data: { processed, failed, skipped },
      message: `Migration: ${processed} processed`,
    };
  }

  private async processMigrationBatch(
    contactIds: string[]
  ): Promise<{ processed: number; failed: number; skipped: number }> {
    let processed = 0,
      failed = 0,
      skipped = 0;

    for (const entityId of contactIds) {
      try {
        const hasKeysResult = await this.hasKeys(entityId);
        if (hasKeysResult.success && hasKeysResult.data) {
          skipped++;
          continue;
        }

        const result = await this.generateAndSaveKeys(entityId);
        if (result.success) {
          processed++;
        } else {
          failed++;
        }
      } catch {
        failed++;
      }
    }
    return { processed, failed, skipped };
  }

  // ============================================================================
  // Private Helpers
  // ============================================================================

  private async fetchEntityForUpdate(entityId: string): Promise<Entity | null> {
    const sql = `SELECT * FROM entities WHERE id = ? AND type = 'Contact' AND is_current = 1`;
    const row = this.executeQuerySingle<any>(sql, [entityId]);
    if (!row) return null;

    return {
      ...row,
      properties:
        typeof row.properties === 'string'
          ? JSON.parse(row.properties)
          : row.properties,
      is_current: sqliteToBool(row.is_current),
      deleted_at: row.deleted_at || null,
      created_by: row.created_by || '',
      updated_by: row.updated_by || '',
    };
  }

  private async saveKeysToEntity(
    entityId: string,
    keys: DedupeKeySet
  ): Promise<ServiceResult<void>> {
    try {
      const sql = `SELECT properties FROM entities WHERE id = ? AND type = 'Contact' AND is_current = 1`;
      const row = this.executeQuerySingle<{ properties: string }>(sql, [
        entityId,
      ]);
      if (!row) return { success: false, error: 'Entity not found', code: 404 };

      const currentProps =
        typeof row.properties === 'string'
          ? JSON.parse(row.properties)
          : row.properties || {};
      const updatedProps = { ...currentProps, dedupe_keys: keys };

      const updateSql = `UPDATE entities SET properties = ?, updated_at = ? WHERE id = ? AND type = 'Contact' AND is_current = 1`;
      const result = this.executeStatement(updateSql, [
        JSON.stringify(updatedProps),
        new Date().toISOString(),
        entityId,
      ]);

      if (result.changes === 0)
        return { success: false, error: 'Update failed', code: 500 };
      return { success: true, data: undefined, message: 'Keys saved' };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return { success: false, error: `Save failed: ${msg}`, code: 500 };
    }
  }

  private fetchContactsWithoutKeys(limit: number, offset: number): string[] {
    const sql = `
      SELECT id FROM entities
      WHERE type = 'Contact' AND is_current = 1
        AND (json_extract(properties, '$.dedupe_keys.generated_at') IS NULL OR json_extract(properties, '$.dedupe_keys') IS NULL)
      ORDER BY created_at ASC LIMIT ? OFFSET ?
    `;
    return this.executeQuery<{ id: string }>(sql, [limit, offset]).map(
      (r) => r.id
    );
  }
}
