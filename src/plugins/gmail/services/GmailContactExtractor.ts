// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/** Contact extraction helpers for GmailScanService */
import { parseEmailHeader, isHumanEmail, normalizeEmail } from './emailParser';
import type { CompanyExtractionService } from '../../../services/kg/integrations/CompanyExtractionService';
import type {
  GmailMessageMetadata,
  DiscoveredContact,
  ScanProgress,
  GmailHeader,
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
   * many messages isn't classified repeatedly. Story 5.13 reuses the same
   * cache for stage-2 (LLM-augmented) verdicts.
   */
  senderClassificationCache?: Map<string, ClassificationResult>;
  /**
   * Story 5.13: optional callback invoked once per cache hit. Used by the
   * scan service to surface `llm_cache_hits` on progress. Not invoked on
   * first sighting (cache miss) or when no classifier is wired.
   */
  onClassificationCacheHit?: () => void;
  /**
   * Story 5.14: optional set of already-processed Gmail message IDs. Used to
   * dedupe across multiple folder passes (e.g. an unlabeled scan that already
   * surfaced some SENT messages by natural ordering, followed by an explicit
   * `labelIds: ['SENT']` pass for guaranteed Sent coverage). When set, the
   * extractor short-circuits on a hit so per-participant counts (`from_count`,
   * `to_count`, `occurrence_count`) don't double-increment.
   */
  processedMessageIds?: Set<string>;
}

export async function extractContactsFromMessage(
  metadata: GmailMessageMetadata,
  ctx: ContactExtractionContext
): Promise<void> {
  // Story 5.14: dedupe across folder passes when a tracking set is wired.
  if (ctx.processedMessageIds) {
    if (ctx.processedMessageIds.has(metadata.id)) return;
    ctx.processedMessageIds.add(metadata.id);
  }

  const contactHeaders = ['From', 'To', 'Cc'];
  const messageDate = metadata.internal_date
    ? new Date(Number(metadata.internal_date)).toISOString()
    : new Date().toISOString();

  // Story 5.13: build a lower-cased header map from the raw headers so the
  // classifier can read List-Unsubscribe / Precedence / Auto-Submitted / etc.
  // We pass this only on the From-header path: classification keys on the
  // sender, never on To/Cc recipients.
  const headerMap = buildHeaderMap(metadata.headers);

  for (const header of metadata.headers) {
    if (!contactHeaders.includes(header.name)) continue;
    const passHeaders = header.name === 'From' ? headerMap : undefined;
    await processHeaderContacts(
      header.value,
      header.name,
      messageDate,
      ctx,
      passHeaders
    );
  }
}

function buildHeaderMap(headers: GmailHeader[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const h of headers) {
    if (typeof h.name === 'string' && typeof h.value === 'string') {
      map[h.name.toLowerCase()] = h.value;
    }
  }
  return map;
}

async function processHeaderContacts(
  headerValue: string,
  headerName: string,
  messageDate: string,
  ctx: ContactExtractionContext,
  headers?: Record<string, string>
): Promise<void> {
  const isFromHeader = headerName === 'From';
  const parsed = parseEmailHeader(headerValue);
  for (const { email, name } of parsed) {
    const normalized = normalizeEmail(email);
    if (shouldSkipEmail(normalized, ctx)) continue;
    await upsertDiscoveredContact(
      { email: normalized, name, messageDate, isFromHeader, headers },
      ctx
    );
  }
}

interface UpsertParams {
  email: string;
  name: string | undefined;
  messageDate: string;
  isFromHeader: boolean;
  headers?: Record<string, string>;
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

async function upsertDiscoveredContact(
  params: UpsertParams,
  ctx: ContactExtractionContext
): Promise<void> {
  const { email, name, messageDate, isFromHeader, headers } = params;
  const existing = ctx.discoveredContacts.get(email);
  if (existing) {
    updateExistingContact(existing, name, messageDate, isFromHeader);
    return;
  }

  // Story 5.12 + 5.13: Inline classifier filter. Drop noise senders before
  // they enter the Map. Cached per-scan so the same sender is never
  // classified twice. Headers are passed only on the From-header path.
  if (ctx.classifier && (await shouldDropAsNoise(email, name, ctx, headers))) {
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
 * Story 5.12 + 5.13: Run the inline ContactClassifier on a previously-unseen
 * sender. Returns true when the sender should be dropped (i.e. classifier
 * says `should_create_suggestion === false`). Increments `noise_filtered`
 * exactly once per dropped sender (cache miss) so the counter mirrors unique
 * drops, not message-level drops.
 *
 * Story 5.13: now uses `classifyWithFallback` so headers and the optional
 * Gemma stage-2 fallback (when wired by `GmailScanService`) take effect.
 */
async function shouldDropAsNoise(
  email: string,
  name: string | undefined,
  ctx: ContactExtractionContext,
  headers?: Record<string, string>
): Promise<boolean> {
  if (!ctx.classifier) return false;

  const cache = ctx.senderClassificationCache;
  const cached = cache?.get(email);
  if (cached) {
    // Already classified this sender during this scan. If it was previously
    // flagged as noise, drop again silently (no extra increment).
    ctx.onClassificationCacheHit?.();
    return !cached.should_create_suggestion;
  }

  const result = await ctx.classifier.classifyWithFallback(
    email,
    { displayName: name },
    headers
  );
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
      signals: result.signals,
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
