// SPDX-License-Identifier: EUPL-1.2
import { DatabaseService as BaseDatabaseService } from '../../BaseService';
import type { ServiceResult, DatabaseService } from '../../../types/services';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { LRUCache } from 'lru-cache';
import type { Entity } from '../EntityService.types';

export interface ContactCacheEntry {
  id: string;
  name: string;
  primary_email: string | null;
  primary_phone: string | null;
  email_count: number;
  phone_count: number;
  current_company: string | null;
  current_company_id: string | null;
  current_position: string | null;
  tags: string[];
  tag_count: number;
  last_interaction_date: Date | null;
  last_interaction_type: string | null;
  meeting_count: number;
  note_count: number;
  created_at: Date;
  updated_at: Date;
  cached_at: Date;
}

export interface CacheStats {
  cached_contacts: number;
  oldest_cache_entry: Date | null;
  newest_cache_entry: Date | null;
  avg_email_count: number;
  avg_phone_count: number;
  contacts_with_company: number;
  contacts_with_interactions: number;
}

export class EntityCacheService extends BaseDatabaseService {
  private entityCache: LRUCache<string, Entity>;
  private contactListCache: Map<string, ContactCacheEntry> = new Map();

  constructor(db: DatabaseService) {
    super('EntityCacheService', db);

    this.entityCache = new LRUCache<string, Entity>({
      max: 1000,
      ttl: 1000 * 60 * 5, // 5 minutes
      updateAgeOnGet: true,
      updateAgeOnHas: true,
    });
  }

  protected async initializeService(): Promise<void> {
    await this.ensureCacheTableExists();
  }

  private async ensureCacheTableExists(): Promise<void> {
    const sql = `
      CREATE TABLE IF NOT EXISTS contact_list_cache (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        primary_email TEXT,
        primary_phone TEXT,
        email_count INTEGER DEFAULT 0,
        phone_count INTEGER DEFAULT 0,
        current_company TEXT,
        current_company_id TEXT,
        current_position TEXT,
        tags TEXT,
        tag_count INTEGER DEFAULT 0,
        last_interaction_date TEXT,
        last_interaction_type TEXT,
        meeting_count INTEGER DEFAULT 0,
        note_count INTEGER DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        cached_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (id) REFERENCES entities(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_cache_name ON contact_list_cache(name);
      CREATE INDEX IF NOT EXISTS idx_cache_company ON contact_list_cache(current_company);
      CREATE INDEX IF NOT EXISTS idx_cache_interaction ON contact_list_cache(last_interaction_date);
      CREATE INDEX IF NOT EXISTS idx_cache_cached_at ON contact_list_cache(cached_at);
    `;

    // Execute DDL statements using db.exec
    if (!(this.db as any)?.db?.exec) {
      throw new Error('Database exec not available');
    }
    (this.db as any).db.exec(sql);
  }

  async refreshContactCache(contactId: string): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        await this.ensureCacheEntryExists(contactId);
        await this.recalculateAllCacheFields(contactId);

        const updatedEntry = await this.getCacheEntry(contactId);
        if (updatedEntry) {
          this.contactListCache.set(contactId, updatedEntry);
        }
      },
      { service: this.serviceName, operation: 'refreshContactCache' }
    );
  }

  private async ensureCacheEntryExists(contactId: string): Promise<void> {
    this.executeStatement(
      `
      INSERT OR IGNORE INTO contact_list_cache (
        id, name, created_at, updated_at, cached_at
      )
      SELECT
        id,
        name,
        created_at,
        updated_at,
        CURRENT_TIMESTAMP
      FROM entities
      WHERE id = ? AND type = 'Contact' AND is_current = 1
    `,
      [contactId]
    );
  }

  private async recalculateAllCacheFields(contactId: string): Promise<void> {
    await this.updateEmailFields(contactId);
    await this.updatePhoneFields(contactId);
    await this.updateCompanyFields(contactId);
    await this.updateTagFields(contactId);
    await this.updateInteractionFields(contactId);
    await this.updateCacheTimestamp(contactId);
  }

  private async updateEmailFields(contactId: string): Promise<void> {
    this.executeStatement(
      `
      UPDATE contact_list_cache
      SET
        primary_email = (
          SELECT e.properties->>'$.address'
          FROM entities e
          JOIN relations r ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'has_email'
            AND r.is_current = 1
            AND e.is_current = 1
            AND e.type = 'Email'
            AND COALESCE(json_extract(r.properties, '$.is_primary'), 'false') = 'true'
          LIMIT 1
        ),
        email_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'has_email'
            AND r.is_current = 1
            AND e.is_current = 1
            AND e.type = 'Email'
        )
      WHERE id = ?
    `,
      [contactId, contactId, contactId]
    );
  }

  private async updatePhoneFields(contactId: string): Promise<void> {
    this.executeStatement(
      `
      UPDATE contact_list_cache
      SET
        primary_phone = (
          SELECT p.properties->>'$.number'
          FROM entities p
          JOIN relations r ON r.to_entity_id = p.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'has_phone'
            AND r.is_current = 1
            AND p.is_current = 1
            AND p.type = 'Phone'
            AND COALESCE(json_extract(r.properties, '$.is_primary'), 'false') = 'true'
          LIMIT 1
        ),
        phone_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities p ON r.to_entity_id = p.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'has_phone'
            AND r.is_current = 1
            AND p.is_current = 1
            AND p.type = 'Phone'
        )
      WHERE id = ?
    `,
      [contactId, contactId, contactId]
    );
  }

  private async updateCompanyFields(contactId: string): Promise<void> {
    this.executeStatement(
      `
      UPDATE contact_list_cache
      SET
        current_company = (
          SELECT e.name
          FROM entities e
          JOIN relations r ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'works_at'
            AND r.is_current = 1
            AND e.is_current = 1
            AND e.type = 'Company'
            AND (r.properties->>'$.is_current' = 'true' OR r.properties->>'$.is_current' IS NULL)
          ORDER BY r.created_at DESC
          LIMIT 1
        ),
        current_company_id = (
          SELECT r.to_entity_id
          FROM entities e
          JOIN relations r ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'works_at'
            AND r.is_current = 1
            AND e.is_current = 1
            AND e.type = 'Company'
            AND (r.properties->>'$.is_current' = 'true' OR r.properties->>'$.is_current' IS NULL)
          ORDER BY r.created_at DESC
          LIMIT 1
        ),
        current_position = (
          SELECT json_extract(r.properties, '$.position')
          FROM entities e
          JOIN relations r ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'works_at'
            AND r.is_current = 1
            AND e.is_current = 1
            AND e.type = 'Company'
            AND (r.properties->>'$.is_current' = 'true' OR r.properties->>'$.is_current' IS NULL)
          ORDER BY r.created_at DESC
          LIMIT 1
        )
      WHERE id = ?
    `,
      [contactId, contactId, contactId, contactId]
    );
  }

  private async updateTagFields(contactId: string): Promise<void> {
    this.executeStatement(
      `
      UPDATE contact_list_cache
      SET
        tags = (
          SELECT json_group_array(e.name)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'has_tag'
            AND r.is_current = 1
            AND e.is_current = 1
            AND e.type = 'Tag'
        ),
        tag_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'has_tag'
            AND r.is_current = 1
            AND e.is_current = 1
            AND e.type = 'Tag'
        )
      WHERE id = ?
    `,
      [contactId, contactId, contactId]
    );
  }

  private async updateInteractionFields(contactId: string): Promise<void> {
    this.executeStatement(
      `
      UPDATE contact_list_cache
      SET
        last_interaction_date = (
          SELECT MAX(e.created_at)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type IN ('participated_in', 'has_note')
            AND r.is_current = 1
            AND e.type IN ('Meeting', 'Call', 'Note')
            AND e.is_current = 1
        ),
        last_interaction_type = (
          SELECT e.type
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type IN ('participated_in', 'has_note')
            AND r.is_current = 1
            AND e.type IN ('Meeting', 'Call', 'Note')
            AND e.is_current = 1
          ORDER BY e.created_at DESC
          LIMIT 1
        ),
        meeting_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'participated_in'
            AND e.type = 'Meeting'
            AND r.is_current = 1
            AND e.is_current = 1
        ),
        note_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'has_note'
            AND e.type = 'Note'
            AND r.is_current = 1
            AND e.is_current = 1
        )
      WHERE id = ?
    `,
      [contactId, contactId, contactId, contactId, contactId]
    );
  }

  private async updateCacheTimestamp(contactId: string): Promise<void> {
    this.executeStatement(
      `
      UPDATE contact_list_cache
      SET cached_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
      [contactId]
    );
  }

  private async getCacheEntry(
    contactId: string
  ): Promise<ContactCacheEntry | null> {
    const row = this.executeQuerySingle<any>(
      `SELECT * FROM contact_list_cache WHERE id = ?`,
      [contactId]
    );
    if (!row) return null;

    return {
      ...row,
      tags: row.tags ? JSON.parse(row.tags) : [],
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
      cached_at: new Date(row.cached_at),
      last_interaction_date: row.last_interaction_date
        ? new Date(row.last_interaction_date)
        : null,
    };
  }

  async getContactListStats(): Promise<ServiceResult<CacheStats>> {
    return safeExecute(
      async () => {
        const stats = this.executeQuerySingle<any>(`
          SELECT
            COUNT(*) as cached_contacts,
            MIN(cached_at) as oldest_cache_entry,
            MAX(cached_at) as newest_cache_entry,
            AVG(email_count) as avg_email_count,
            AVG(phone_count) as avg_phone_count,
            COUNT(CASE WHEN current_company IS NOT NULL THEN 1 END) as contacts_with_company,
            COUNT(CASE WHEN last_interaction_date IS NOT NULL THEN 1 END) as contacts_with_interactions
          FROM contact_list_cache
        `);

        return {
          cached_contacts: stats.cached_contacts || 0,
          oldest_cache_entry: stats.oldest_cache_entry
            ? new Date(stats.oldest_cache_entry)
            : null,
          newest_cache_entry: stats.newest_cache_entry
            ? new Date(stats.newest_cache_entry)
            : null,
          avg_email_count: Math.round(stats.avg_email_count || 0),
          avg_phone_count: Math.round(stats.avg_phone_count || 0),
          contacts_with_company: stats.contacts_with_company || 0,
          contacts_with_interactions: stats.contacts_with_interactions || 0,
        };
      },
      { service: this.serviceName, operation: 'getContactListStats' }
    );
  }

  async warmCache(entityIds: string[]): Promise<void> {
    if (entityIds.length === 0) return;

    const placeholders = entityIds.map(() => '?').join(',');
    const rows = this.executeQuery<any>(
      `
      SELECT * FROM entities
      WHERE id IN (${placeholders})
        AND is_current = 1
    `,
      entityIds
    );
    const entities = rows.map((row) => ({
      ...row,
      properties: JSON.parse(row.properties),
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
    }));

    for (const entity of entities) {
      this.entityCache.set(entity.id, entity);
    }
  }

  getCacheStats(): {
    size: number;
    maxSize: number;
    hits: number;
    misses: number;
    hitRate: number;
  } {
    const calculatedSize = this.entityCache.size;

    return {
      size: calculatedSize,
      maxSize: this.entityCache.max,
      hits: 0,
      misses: 0,
      hitRate: 0,
    };
  }

  getFromCache(id: string): Entity | undefined {
    return this.entityCache.get(id);
  }

  setInCache(id: string, entity: Entity): void {
    this.entityCache.set(id, entity);
  }

  deleteFromCache(id: string): void {
    this.entityCache.delete(id);
  }

  clearCache(): void {
    this.entityCache.clear();
    this.contactListCache.clear();
  }
}
