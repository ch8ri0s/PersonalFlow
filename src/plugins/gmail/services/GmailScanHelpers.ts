// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * GmailScanHelpers - Extracted helpers for GmailScanService
 * Keeps the main service file under the max-lines lint limit.
 */
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../types/services';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { EntityService } from '../../../services/kg/EntityService.types';
import type { DiscoveredContact, ScanProgress } from './GmailScanService.types';

/** Build a company summary from discovered contacts, grouped by domain (Story 5.3). */
export function buildCompanySummary(
  discoveredContacts: Map<string, DiscoveredContact>
): ServiceResult<
  Array<{
    domain: string;
    company_name: string;
    confidence: number;
    contact_count: number;
  }>
> {
  const companyMap = new Map<
    string,
    {
      domain: string;
      company_name: string;
      confidence: number;
      contact_count: number;
    }
  >();

  for (const contact of discoveredContacts.values()) {
    if (!contact.company) continue;
    const existing = companyMap.get(contact.company.domain);
    if (existing) {
      existing.contact_count++;
    } else {
      companyMap.set(contact.company.domain, {
        domain: contact.company.domain,
        company_name: contact.company.company_name,
        confidence: contact.company.confidence,
        contact_count: 1,
      });
    }
  }

  const companies = Array.from(companyMap.values());
  companies.sort((a, b) => b.contact_count - a.contact_count);
  return { success: true, data: companies };
}

/** Persist scan history record to gmail_scan_history table (Story 5.6 Task 6). */
export async function saveScanHistory(
  dbService: IDatabaseAccess | null,
  scanProgress: ScanProgress | null,
  discoveredCount: number
): Promise<void> {
  if (!dbService || !scanProgress) return;

  try {
    dbService
      .prepare(
        `
      INSERT INTO gmail_scan_history
        (started_at, completed_at, emails_scanned, contacts_discovered, contacts_skipped_duplicate, status)
      VALUES (?, ?, ?, ?, ?, ?)
    `
      )
      .run(
        scanProgress.started_at,
        new Date().toISOString(),
        scanProgress.scanned_emails,
        discoveredCount,
        scanProgress.duplicates_skipped,
        scanProgress.status
      );
  } catch (error) {
    logger.debug('Could not save scan history:', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** Store last successful scan timestamp as a Setting entity.
 *  Uses query-then-upsert pattern; safe because scans are serialized via scanLock. */
export async function storeLastScanTimestamp(
  entityService: EntityService
): Promise<void> {
  const timestamp = new Date().toISOString();

  try {
    const existing = await entityService.queryEntities({
      type: 'Setting',
      properties: { key: 'gmail_last_scan_at' },
    });

    if (
      existing.success &&
      existing.data &&
      existing.data.entities.length > 0
    ) {
      await entityService.updateEntity(existing.data.entities[0].id, {
        value: timestamp,
      });
    } else {
      await entityService.createEntity('Setting', {
        key: 'gmail_last_scan_at',
        value: timestamp,
        category: 'gmail_scan',
      });
    }
  } catch (error) {
    if (error instanceof Error) {
      logger.warn('Failed to store last scan timestamp:', {
        error: error.message,
      });
    }
  }
}

/** Update scan progress metrics (rate, ETA, company count). */
export function updateProgressMetrics(
  scanProgress: ScanProgress,
  totalProcessed: number,
  discoveredContacts: Map<string, DiscoveredContact>
): void {
  scanProgress.scanned_emails = totalProcessed;
  scanProgress.discovered_contacts = discoveredContacts.size;

  // Count unique companies (Story 5.3)
  const uniqueDomains = new Set<string>();
  for (const contact of discoveredContacts.values()) {
    if (contact.company?.domain) {
      uniqueDomains.add(contact.company.domain);
    }
  }
  scanProgress.discovered_companies = uniqueDomains.size;

  const elapsedMs = Date.now() - new Date(scanProgress.started_at).getTime();
  const elapsedMinutes = elapsedMs / 60000;

  if (elapsedMinutes > 0) {
    scanProgress.scan_rate_per_minute = Math.round(
      totalProcessed / elapsedMinutes
    );
    const remaining = scanProgress.total_emails - totalProcessed;
    if (remaining > 0 && scanProgress.scan_rate_per_minute > 0) {
      scanProgress.estimated_remaining_seconds = Math.round(
        (remaining / scanProgress.scan_rate_per_minute) * 60
      );
    }
  }
}

/** Get the last scan timestamp from settings (for incremental scanning). */
export async function getLastScanTimestamp(
  entityService: EntityService
): Promise<string | null> {
  try {
    const result = await entityService.queryEntities({
      type: 'Setting',
      properties: { key: 'gmail_last_scan_at' },
    });

    if (result.success && result.data && result.data.entities.length > 0) {
      return result.data.entities[0].properties?.value || null;
    }
    return null;
  } catch {
    return null;
  }
}
