// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * GmailScanHelpers - Extracted helpers for GmailScanService
 * Keeps the main service file under the max-lines lint limit.
 */
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { EntityService } from '../../../services/kg/EntityService.types';
import type { AuditLogService } from '../../../services/kg/privacy/AuditLogService';
import type { ActivityRegistryService } from '../../../services/kg/orchestration/ActivityRegistryService';
import type { GmailService } from './GmailService';
import {
  isRateLimitError,
  isAuthError as isAuthErrorCheck,
} from './gmailApiClient';
import { RATE_LIMIT_CONFIG } from './GmailScanService.types';
import type { DiscoveredContact, ScanProgress } from './GmailScanService.types';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
  ConsentGatedError,
} from '../../../services/kg/privacy/consentInterlock';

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

/** Log a Gmail audit event (no-op when auditLogService is null). */
export async function logGmailAuditEvent(
  auditLogService: AuditLogService | null,
  description: string,
  metadata?: Record<string, unknown>
): Promise<void> {
  if (!auditLogService) return;
  try {
    await auditLogService.logEvent('sync', description, {
      integration: 'gmail',
      processed_locally: true,
      metadata_json: metadata ? JSON.stringify(metadata) : undefined,
    });
  } catch (error) {
    logger.warn('Failed to log Gmail scan audit event', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * 401 branch of {@link handleGmailBatchError}: try one token refresh. Returns
 * true to retry the batch, false (with the generic re-connect message) on an
 * ordinary refresh failure.
 *
 * DW-178 — a consent refusal is not an expired token. When the (gated)
 * refresh reports a `CONSENT_*` code, throw a {@link ConsentGatedError} so the
 * code reaches `applyGmailScanError` and lands on `scanProgress.error_code`.
 */
async function handleGmailAuthError(opts: {
  integrationId: string;
  gmailService: GmailService;
  scanProgress: ScanProgress | null;
  emitProgress: () => void;
}): Promise<boolean> {
  const { integrationId, gmailService, scanProgress, emitProgress } = opts;
  logger.warn('Gmail API auth error (401), attempting token refresh');
  let refreshResult: Awaited<ReturnType<GmailService['refreshTokens']>> | null =
    null;
  try {
    refreshResult = await gmailService.refreshTokens(integrationId);
    if (refreshResult.success) {
      logger.info('Token refresh succeeded after 401, retrying batch');
      return true;
    }
  } catch (refreshError) {
    logger.warn('Token refresh failed after 401:', {
      error:
        refreshError instanceof Error
          ? refreshError.message
          : String(refreshError),
    });
  }
  const refusalCode = refreshResult?.code;
  if (
    refusalCode === CONSENT_REQUIRED_CODE ||
    refusalCode === CONSENT_UNAVAILABLE_CODE
  ) {
    throw new ConsentGatedError(
      refusalCode,
      refreshResult?.error ?? 'Gmail access refused by the consent gate'
    );
  }
  if (scanProgress) {
    scanProgress.error_message =
      'Authentication expired. Please re-connect Gmail.';
    scanProgress.status = 'error';
    emitProgress();
  }
  return false;
}

/** Handle a batch fetch error — returns true if the caller should retry. */
export async function handleGmailBatchError(opts: {
  error: unknown;
  retryCount: number;
  integrationId: string;
  gmailService: GmailService;
  scanProgress: ScanProgress | null;
  emitProgress: () => void;
}): Promise<boolean> {
  const {
    error,
    retryCount,
    integrationId,
    gmailService,
    scanProgress,
    emitProgress,
  } = opts;

  if (isAuthErrorCheck(error)) {
    return handleGmailAuthError({
      integrationId,
      gmailService,
      scanProgress,
      emitProgress,
    });
  }

  if (!isRateLimitError(error)) {
    return false;
  }

  if (retryCount >= RATE_LIMIT_CONFIG.max_retries) {
    throw new Error('Gmail API rate limit exceeded after maximum retries');
  }

  const backoffMs = Math.min(
    RATE_LIMIT_CONFIG.initial_backoff_ms *
      Math.pow(RATE_LIMIT_CONFIG.backoff_multiplier, retryCount),
    RATE_LIMIT_CONFIG.max_backoff_ms
  );

  if (scanProgress) {
    scanProgress.rate_limited = true;
    scanProgress.rate_limit_retry_in_seconds = Math.ceil(backoffMs / 1000);
    emitProgress();
  }

  logger.warn(
    `Gmail API rate limited, retrying in ${backoffMs}ms (attempt ${retryCount + 1}/${RATE_LIMIT_CONFIG.max_retries})`
  );
  await new Promise((resolve) => setTimeout(resolve, backoffMs));

  if (scanProgress) {
    scanProgress.rate_limited = false;
    scanProgress.rate_limit_retry_in_seconds = undefined;
    emitProgress();
  }

  return true;
}

/** Apply scan error state and fail the activity registration. Returns the cleared activityId (null). */
export function applyGmailScanError(opts: {
  error: unknown;
  scanProgress: ScanProgress | null;
  emitProgress: () => void;
  activityRegistryService: ActivityRegistryService | null;
  activityId: string | null;
}): null {
  const {
    error,
    scanProgress,
    emitProgress,
    activityRegistryService,
    activityId,
  } = opts;
  if (scanProgress) {
    scanProgress.status = 'error';
    scanProgress.error_message =
      error instanceof Error ? error.message : 'Scan failed';
    scanProgress.error_code =
      error instanceof ConsentGatedError ? error.code : undefined;
    emitProgress();
  }
  if (activityRegistryService && activityId) {
    activityRegistryService.failActivity(
      activityId,
      error instanceof Error ? error.message : 'Scan failed',
      error instanceof ConsentGatedError ? error.code : undefined
    );
  }
  return null;
}
