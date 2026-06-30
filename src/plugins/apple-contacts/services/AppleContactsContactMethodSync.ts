// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple Contacts — Contact Method Sync (emails & phones)
 *
 * Extracted from AppleContactsSyncService.ts for module decomposition.
 * Handles email/phone entity creation, relation linking, batch querying,
 * and Apple label → PersonalFLOW type mapping.
 */

import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type {
  Entity,
  EntityService,
} from '../../../services/kg/EntityService.types';
import type { RelationshipService } from '../../../services/kg/RelationshipService.types';
import type { AppleContact } from '../types/AppleContactsSyncService.types';
import { logger } from '../../../utils/logger';

/** Dependencies required by contact-method sync operations */
export interface ContactMethodSyncDeps {
  entityService: EntityService;
  relationshipService: RelationshipService;
  executeQuery: <T>(sql: string, params?: unknown[]) => T[];
}

function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

/** Map Apple label to PersonalFLOW type */
export function mapAppleLabelToType(label: string): string {
  const lower = label.toLowerCase();
  if (lower.includes('work')) return 'work';
  if (lower.includes('home')) return 'home';
  if (lower.includes('mobile') || lower.includes('cell')) return 'mobile';
  if (lower.includes('main')) return 'main';
  return 'other';
}

/**
 * Mirrors the regex in services/kg/validation/ValidationHelpers.isValidEmail so
 * Apple Contacts entries that would be rejected downstream by EntityValidators
 * are skipped here with a debug log instead of producing error-level noise.
 * macOS Address Book often stores Exchange Legacy DNs and bare display names
 * in the email field for legacy contacts.
 */
const SMTP_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Counts of contact methods skipped because they failed format validation. */
export interface ContactMethodSyncResult {
  skippedInvalidEmails: number;
  skippedInvalidPhones: number;
}

// eslint-disable-next-line max-lines-per-function, complexity, sonarjs/cognitive-complexity -- Complex sync logic with batch operations
export async function syncContactMethods(
  deps: ContactMethodSyncDeps,
  contactId: string,
  appleContact: AppleContact
): Promise<ContactMethodSyncResult> {
  const startTime = performance.now();
  let skippedInvalidEmails = 0;
  const skippedInvalidPhones = 0;

  try {
    // Prepare batch operations
    const emailOperations: Array<{ entity: any; relation: any }> = [];
    const phoneOperations: Array<{ entity: any; relation: any }> = [];

    // Process emails in batch
    if (appleContact.emailAddresses && appleContact.emailAddresses.length > 0) {
      // Intra-contact dedup: keep first occurrence per normalized email
      const seenEmails = new Map<string, string>();
      const uniqueEmailEntries: Array<{
        value: string;
        label: string;
        normalized: string;
      }> = [];
      for (const e of appleContact.emailAddresses) {
        if (!SMTP_EMAIL_REGEX.test(e.value)) {
          skippedInvalidEmails++;
          logger.debug('Apple Contacts: skipping invalid email format', {
            contactId,
            value: e.value,
            label: e.label,
          });
          continue;
        }
        const normalized = e.value.toLowerCase();
        if (seenEmails.has(normalized)) {
          logger.debug('Intra-contact email dedup: skipping duplicate', {
            contactId,
            email: normalized,
            skippedLabel: e.label,
            keptLabel: seenEmails.get(normalized),
          });
        } else {
          seenEmails.set(normalized, e.label);
          uniqueEmailEntries.push({
            value: e.value,
            label: e.label,
            normalized,
          });
        }
      }

      const existingEmails: any[] = [];
      for (const chunk of chunkArray(
        uniqueEmailEntries.map((e) => e.normalized),
        500
      )) {
        const existingEmailsQuery = `
            SELECT * FROM entities
            WHERE type = 'Email'
              AND LOWER(json_extract(properties, '$.address')) IN (${chunk.map(() => '?').join(',')})
              AND is_current = 1
              AND deleted_at IS NULL
          `;
        existingEmails.push(
          ...deps.executeQuery<any>(existingEmailsQuery, chunk)
        );
      }
      const existingEmailMap = new Map(
        existingEmails.map((e) => [
          JSON.parse(e.properties).address.toLowerCase(),
          e,
        ])
      );

      for (const emailData of uniqueEmailEntries) {
        const existing = existingEmailMap.get(emailData.normalized);
        const isPrimary =
          emailData.label.toLowerCase().includes('main') ||
          emailData.label.toLowerCase().includes('primary');

        if (!existing) {
          emailOperations.push({
            entity: {
              type: 'Email',
              data: {
                address: emailData.value,
                type: mapAppleLabelToType(emailData.label),
                source: 'apple_contacts',
              },
            },
            relation: {
              type: 'has_email',
              properties: {
                type: mapAppleLabelToType(emailData.label),
                is_primary: isPrimary,
                source: 'apple_contacts',
              },
            },
          });
        } else {
          const emailExistsRaw = await deps.relationshipService.relationExists(
            contactId,
            existing.id,
            'has_email'
          );
          const emailLinked =
            typeof emailExistsRaw === 'boolean'
              ? emailExistsRaw
              : ((emailExistsRaw as unknown as ServiceResult<boolean>)?.data ??
                false);
          if (!emailLinked) {
            await deps.relationshipService.createRelation({
              from: contactId,
              to: existing.id,
              type: 'has_email',
              properties: {
                type: mapAppleLabelToType(emailData.label),
                is_primary: isPrimary,
                source: 'apple_contacts',
              },
            });
          }
        }
      }
    }

    // Process phones in batch
    if (appleContact.phoneNumbers && appleContact.phoneNumbers.length > 0) {
      // Intra-contact dedup: keep first occurrence per normalized phone
      const seenPhones = new Map<string, string>();
      const uniquePhoneEntries: Array<{
        value: string;
        label: string;
        normalized: string;
      }> = [];
      for (const p of appleContact.phoneNumbers) {
        const normalized = p.value.replace(/[\s\-.()]/g, '');
        if (seenPhones.has(normalized)) {
          logger.debug('Intra-contact phone dedup: skipping duplicate', {
            contactId,
            phone: normalized,
            skippedLabel: p.label,
            keptLabel: seenPhones.get(normalized),
          });
        } else {
          seenPhones.set(normalized, p.label);
          uniquePhoneEntries.push({
            value: p.value,
            label: p.label,
            normalized,
          });
        }
      }

      const existingPhones: any[] = [];
      for (const chunk of chunkArray(
        uniquePhoneEntries.map((p) => p.normalized),
        500
      )) {
        const existingPhonesQuery = `
            SELECT * FROM entities
            WHERE type = 'Phone'
              AND REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(json_extract(properties, '$.number'), '-', ''), ' ', ''), '(', ''), ')', ''), '.', '') IN (${chunk.map(() => '?').join(',')})
              AND is_current = 1
              AND deleted_at IS NULL
          `;
        existingPhones.push(
          ...deps.executeQuery<any>(existingPhonesQuery, chunk)
        );
      }
      const existingPhoneMap = new Map(
        existingPhones.map((p) => [
          JSON.parse(p.properties).number.replace(/[\s\-.()]/g, ''),
          p,
        ])
      );

      for (const phoneData of uniquePhoneEntries) {
        const existing = existingPhoneMap.get(phoneData.normalized);
        const isPrimary =
          phoneData.label.toLowerCase().includes('main') ||
          phoneData.label.toLowerCase().includes('primary');

        if (!existing) {
          phoneOperations.push({
            entity: {
              type: 'Phone',
              data: {
                number: phoneData.value,
                type: mapAppleLabelToType(phoneData.label),
                source: 'apple_contacts',
              },
            },
            relation: {
              type: 'has_phone',
              properties: {
                type: mapAppleLabelToType(phoneData.label),
                is_primary: isPrimary,
                source: 'apple_contacts',
              },
            },
          });
        } else {
          const phoneExistsRaw = await deps.relationshipService.relationExists(
            contactId,
            existing.id,
            'has_phone'
          );
          const phoneLinked =
            typeof phoneExistsRaw === 'boolean'
              ? phoneExistsRaw
              : ((phoneExistsRaw as unknown as ServiceResult<boolean>)?.data ??
                false);
          if (!phoneLinked) {
            await deps.relationshipService.createRelation({
              from: contactId,
              to: existing.id,
              type: 'has_phone',
              properties: {
                type: mapAppleLabelToType(phoneData.label),
                is_primary: isPrimary,
                source: 'apple_contacts',
              },
            });
          }
        }
      }
    }

    // Execute batch operations
    for (const op of emailOperations) {
      const createResult = await deps.entityService.createEntity(
        op.entity.type,
        op.entity.data
      );
      if (createResult.success && createResult.data) {
        await deps.relationshipService.createRelation({
          from: contactId,
          to: createResult.data.id,
          type: op.relation.type,
          properties: op.relation.properties,
        });
      }
    }

    for (const op of phoneOperations) {
      const createResult = await deps.entityService.createEntity(
        op.entity.type,
        op.entity.data
      );
      if (createResult.success && createResult.data) {
        await deps.relationshipService.createRelation({
          from: contactId,
          to: createResult.data.id,
          type: op.relation.type,
          properties: op.relation.properties,
        });
      }
    }

    const rawEmailCount = appleContact.emailAddresses?.length || 0;
    const rawPhoneCount = appleContact.phoneNumbers?.length || 0;
    const dedupedEmailCount = emailOperations.length;
    const dedupedPhoneCount = phoneOperations.length;
    const duration = performance.now() - startTime;
    logger.info(`Contact methods sync completed in ${duration.toFixed(2)}ms`, {
      contactId,
      rawEmailCount,
      rawPhoneCount,
      dedupedEmails: rawEmailCount - dedupedEmailCount,
      dedupedPhones: rawPhoneCount - dedupedPhoneCount,
      newEmails: dedupedEmailCount,
      newPhones: dedupedPhoneCount,
      skippedInvalidEmails,
      skippedInvalidPhones,
    });

    return { skippedInvalidEmails, skippedInvalidPhones };
  } catch (error) {
    const duration = performance.now() - startTime;
    logger.error(`Contact methods sync failed after ${duration.toFixed(2)}ms`, {
      error: error as Error,
      contactId,
    });
    throw error;
  }
}

export async function getContactMethods(
  deps: ContactMethodSyncDeps,
  contactId: string
): Promise<ServiceResult<{ emails: Entity[]; phones: Entity[] }>> {
  const startTime = performance.now();

  try {
    const contactMethodsSql = `
        WITH contact_methods AS (
          SELECT
            e.*,
            r.relation_type,
            r.properties as relation_properties,
            ROW_NUMBER() OVER (
              PARTITION BY r.relation_type, e.id
              ORDER BY r.created_at DESC
            ) as rn
          FROM entities e
          INNER JOIN relations r ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type IN ('has_email', 'has_phone')
            AND r.deleted_at IS NULL
            AND e.is_current = 1
            AND e.deleted_at IS NULL
        )
        SELECT * FROM contact_methods WHERE rn = 1
        ORDER BY relation_type, created_at DESC
      `;

    const rows = deps.executeQuery<any>(contactMethodsSql, [contactId]);

    const emails: Entity[] = [];
    const phones: Entity[] = [];

    for (const row of rows) {
      const entity: Entity = {
        id: row.id,
        type: row.type,
        name: row.name,
        properties: row.properties ? JSON.parse(row.properties) : null,
        confidence: row.confidence || 1.0,
        is_current: row.is_current,
        created_at: row.created_at,
        updated_at: row.updated_at,
        deleted_at: row.deleted_at || null,
      };

      if (row.relation_type === 'has_email') {
        emails.push(entity);
      } else if (row.relation_type === 'has_phone') {
        phones.push(entity);
      }
    }

    const duration = performance.now() - startTime;

    if (duration > 100) {
      logger.warn(
        `Slow query detected: getContactMethods took ${duration.toFixed(2)}ms`,
        { contactId, emailCount: emails.length, phoneCount: phones.length }
      );
    } else {
      logger.debug(
        `Query getContactMethods completed in ${duration.toFixed(2)}ms`,
        { contactId, emailCount: emails.length, phoneCount: phones.length }
      );
    }

    return { success: true, data: { emails, phones } };
  } catch (error) {
    const duration = performance.now() - startTime;
    logger.error(
      `Query getContactMethods failed after ${duration.toFixed(2)}ms`,
      { error: error as Error, contactId }
    );
    return { success: false, error: (error as Error).message };
  }
}

export async function batchGetContactMethods(
  deps: ContactMethodSyncDeps,
  contactIds: string[]
): Promise<ServiceResult<Map<string, { emails: Entity[]; phones: Entity[] }>>> {
  const startTime = performance.now();

  try {
    if (contactIds.length === 0) {
      return { success: true, data: new Map() };
    }

    const allResults: any[] = [];
    for (const chunk of chunkArray(contactIds, 500)) {
      const placeholders = chunk.map(() => '?').join(',');
      const batchSql = `
          WITH contact_methods AS (
            SELECT
              e.*,
              r.from_entity_id as contact_id,
              r.relation_type,
              r.properties as relation_properties,
              ROW_NUMBER() OVER (
                PARTITION BY r.from_entity_id, r.relation_type, e.id
                ORDER BY r.created_at DESC
              ) as rn
            FROM entities e
            INNER JOIN relations r ON r.to_entity_id = e.id
            WHERE r.from_entity_id IN (${placeholders})
              AND r.relation_type IN ('has_email', 'has_phone')
              AND r.deleted_at IS NULL
              AND e.is_current = 1
            AND e.deleted_at IS NULL
        )
        SELECT * FROM contact_methods WHERE rn = 1
        ORDER BY contact_id, relation_type, created_at DESC
      `;

      allResults.push(...deps.executeQuery<any>(batchSql, chunk));
    }

    const rows = allResults;

    const contactMethodsMap = new Map<
      string,
      { emails: Entity[]; phones: Entity[] }
    >();

    for (const contactId of contactIds) {
      contactMethodsMap.set(contactId, { emails: [], phones: [] });
    }

    for (const row of rows) {
      const entity: Entity = {
        id: row.id,
        type: row.type,
        name: row.name,
        properties: row.properties ? JSON.parse(row.properties) : null,
        confidence: row.confidence || 1.0,
        is_current: row.is_current,
        created_at: row.created_at,
        updated_at: row.updated_at,
        deleted_at: row.deleted_at || null,
      };

      const contactMethods = contactMethodsMap.get(row.contact_id);
      if (contactMethods) {
        if (row.relation_type === 'has_email') {
          contactMethods.emails.push(entity);
        } else if (row.relation_type === 'has_phone') {
          contactMethods.phones.push(entity);
        }
      }
    }

    const duration = performance.now() - startTime;
    logger.info(
      `Batch query batchGetContactMethods completed in ${duration.toFixed(2)}ms`,
      { contactCount: contactIds.length, totalResults: rows.length }
    );

    return { success: true, data: contactMethodsMap };
  } catch (error) {
    const duration = performance.now() - startTime;
    logger.error(
      `Batch query batchGetContactMethods failed after ${duration.toFixed(2)}ms`,
      { error: error as Error, contactCount: contactIds.length }
    );
    return { success: false, error: (error as Error).message };
  }
}
