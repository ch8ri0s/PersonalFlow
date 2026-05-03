// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/** Contact extraction helpers for GmailScanService */
import { parseEmailHeader, isHumanEmail, normalizeEmail } from './emailParser';
import type { CompanyExtractionService } from '../../../services/kg/integrations/CompanyExtractionService';
import type {
  GmailMessageMetadata,
  DiscoveredContact,
  ScanProgress,
} from './GmailScanService.types';
import type { GmailScanSkipCache } from './GmailScanSkipCache';
import type {
  ContactClassifier,
  ClassificationResult,
} from '../../../services/kg/integrations/ContactClassifier';
import { logger } from '../../../utils/logger';

export interface ContactExtractionContext {
  userEmail: string | null;
  scanProgress: ScanProgress | null;
  discoveredContacts: Map<string, DiscoveredContact>;
  skipCache: GmailScanSkipCache;
  companyExtractionService: CompanyExtractionService;
  /**
   * Story 5.12: Optional inline classifier. When present, each newly-extracted
   * sender is classified BEFORE entering `discoveredContacts`. Senders flagged
   * with `should_create_suggestion === false` are dropped and counted as
   * `noise_filtered` on `scanProgress`.
   *
   * The post-scan classifier in `ContactSuggestionPipeline` continues to run
   * as a safety net — no double counting because filtered senders never reach
   * the pipeline.
   */
  classifier?: ContactClassifier;
  /**
   * Story 5.12: Per-scan classification cache so the same sender appearing in
   * many messages isn't classified repeatedly.
   */
  senderClassificationCache?: Map<string, ClassificationResult>;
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
    processHeaderContacts(header.value, header.name, messageDate, ctx);
  }
}

function processHeaderContacts(
  headerValue: string,
  headerName: string,
  messageDate: string,
  ctx: ContactExtractionContext
): void {
  const isFromHeader = headerName === 'From';
  const parsed = parseEmailHeader(headerValue);
  for (const { email, name } of parsed) {
    const normalized = normalizeEmail(email);
    if (shouldSkipEmail(normalized, ctx)) continue;
    upsertDiscoveredContact(normalized, name, messageDate, isFromHeader, ctx);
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
  isFromHeader: boolean,
  ctx: ContactExtractionContext
): void {
  const existing = ctx.discoveredContacts.get(email);
  if (existing) {
    updateExistingContact(existing, name, messageDate, isFromHeader);
    return;
  }

  // Story 5.12: Inline classifier filter. Drop noise senders before they enter
  // the Map. Cached per-scan so the same sender is never classified twice.
  if (ctx.classifier && shouldDropAsNoise(email, name, ctx)) {
    return;
  }

  const companyExtraction =
    ctx.companyExtractionService.extractCompanyFromEmail(email);
  ctx.discoveredContacts.set(email, {
    email,
    name: name || undefined,
    first_seen_at: messageDate,
    last_seen_at: messageDate,
    occurrence_count: 1,
    from_count: isFromHeader ? 1 : 0,
    to_count: isFromHeader ? 0 : 1,
    company: companyExtraction
      ? {
          domain: companyExtraction.domain,
          company_name: companyExtraction.company_name,
          confidence: companyExtraction.confidence,
        }
      : undefined,
  });
}

/**
 * Story 5.12: Run the inline ContactClassifier on a previously-unseen sender.
 * Returns true when the sender should be dropped (i.e. classifier says
 * `should_create_suggestion === false`). Increments `noise_filtered` exactly
 * once per dropped sender (cache miss) so the counter mirrors unique drops,
 * not message-level drops.
 */
function shouldDropAsNoise(
  email: string,
  name: string | undefined,
  ctx: ContactExtractionContext
): boolean {
  if (!ctx.classifier) return false;

  const cache = ctx.senderClassificationCache;
  const cached = cache?.get(email);
  if (cached) {
    // Already classified this sender during this scan. If it was previously
    // flagged as noise, drop again silently (no extra increment).
    return !cached.should_create_suggestion;
  }

  const result = ctx.classifier.classify(email, { displayName: name });
  cache?.set(email, result);

  if (!result.should_create_suggestion) {
    if (ctx.scanProgress) {
      ctx.scanProgress.noise_filtered =
        (ctx.scanProgress.noise_filtered ?? 0) + 1;
    }
    logger.debug('GmailContactExtractor: classifier dropped sender', {
      email,
      classification: result.classification,
      confidence: result.confidence,
    });
    return true;
  }

  return false;
}

function updateExistingContact(
  contact: DiscoveredContact,
  name: string | undefined,
  messageDate: string,
  isFromHeader: boolean
): void {
  contact.occurrence_count++;
  if (isFromHeader) {
    contact.from_count++;
  } else {
    contact.to_count++;
  }
  if (messageDate > contact.last_seen_at) {
    contact.last_seen_at = messageDate;
    if (name && !contact.name) contact.name = name;
  }
  if (messageDate < contact.first_seen_at) contact.first_seen_at = messageDate;
}
