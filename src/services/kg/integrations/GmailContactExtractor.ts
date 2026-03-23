// SPDX-License-Identifier: EUPL-1.2
/** Contact extraction helpers for GmailScanService */
import { parseEmailHeader, isHumanEmail, normalizeEmail } from './emailParser';
import type { CompanyExtractionService } from './CompanyExtractionService';
import type {
  GmailMessageMetadata,
  DiscoveredContact,
  ScanProgress,
} from './GmailScanService.types';
import type { GmailScanSkipCache } from './GmailScanSkipCache';
import { logger } from '../../../utils/logger';

export interface ContactExtractionContext {
  userEmail: string | null;
  scanProgress: ScanProgress | null;
  discoveredContacts: Map<string, DiscoveredContact>;
  skipCache: GmailScanSkipCache;
  companyExtractionService: CompanyExtractionService;
}

export function extractContactsFromMessage(
  metadata: GmailMessageMetadata,
  ctx: ContactExtractionContext
): void {
  const contactHeaders = ['From', 'To', 'Cc'];
  const messageDate = metadata.internal_date
    ? new Date(Number(metadata.internal_date)).toISOString()
    : new Date().toISOString();

  for (const header of metadata.headers) {
    if (!contactHeaders.includes(header.name)) continue;
    processHeaderContacts(header.value, messageDate, ctx);
  }
}

function processHeaderContacts(
  headerValue: string,
  messageDate: string,
  ctx: ContactExtractionContext
): void {
  const parsed = parseEmailHeader(headerValue);
  for (const { email, name } of parsed) {
    const normalized = normalizeEmail(email);
    if (shouldSkipEmail(normalized, ctx)) continue;
    upsertDiscoveredContact(normalized, name, messageDate, ctx);
  }
}

function shouldSkipEmail(
  normalized: string,
  ctx: ContactExtractionContext
): boolean {
  if (ctx.userEmail && normalized === ctx.userEmail) return true;
  if (!isHumanEmail(normalized)) return true;

  const skipReason = ctx.skipCache.getSkipReason(normalized);
  if (skipReason) {
    logger.debug('Skipping email (duplicate)', {
      email: normalized,
      reason: skipReason,
    });
    if (ctx.scanProgress) {
      ctx.scanProgress.duplicates_skipped++;
    }
    return true;
  }
  return false;
}

function upsertDiscoveredContact(
  email: string,
  name: string | undefined,
  messageDate: string,
  ctx: ContactExtractionContext
): void {
  const existing = ctx.discoveredContacts.get(email);
  if (existing) {
    updateExistingContact(existing, name, messageDate);
  } else {
    const companyExtraction =
      ctx.companyExtractionService.extractCompanyFromEmail(email);
    ctx.discoveredContacts.set(email, {
      email,
      name: name || undefined,
      first_seen_at: messageDate,
      last_seen_at: messageDate,
      occurrence_count: 1,
      company: companyExtraction
        ? {
            domain: companyExtraction.domain,
            company_name: companyExtraction.company_name,
            confidence: companyExtraction.confidence,
          }
        : undefined,
    });
  }
}

function updateExistingContact(
  contact: DiscoveredContact,
  name: string | undefined,
  messageDate: string
): void {
  contact.occurrence_count++;
  if (messageDate > contact.last_seen_at) {
    contact.last_seen_at = messageDate;
    if (name && !contact.name) contact.name = name;
  }
  if (messageDate < contact.first_seen_at) contact.first_seen_at = messageDate;
}
