// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * messageProcessor - Extracted page-fetch / batch-processing loop for
 * GmailScanService. Keeps the orchestrator under the max-lines lint limit
 * while preserving behavior exactly (metadata-only Gmail API access, the
 * Story 5.12 unique-sender cap, Story 5.13 LLM cache-hit accounting, and the
 * Story 5.14 SENT-pass dedup).
 *
 * Privacy note: this module never changes the Gmail scope, endpoint, or query
 * shape — it forwards to `fetchMessageList` / `fetchBatchMetadata`, which use
 * the metadata format only.
 */
import { logger } from '../../../../utils/logger';
import type { GmailService } from '../GmailService';
import type {
  ScanProgress,
  ScanOptions,
  DiscoveredContact,
} from '../GmailScanService.types';
import { GMAIL_SCAN_CONFIG } from '../GmailScanService.types';
import {
  fetchMessageList,
  fetchBatchMetadata,
  selectMessagesAfter,
} from '../gmailApiClient';
import type { GmailScanSkipCache } from '../GmailScanSkipCache';
import type { CompanyExtractionService } from '../../../../services/kg/integrations/CompanyExtractionService';
import type { ContactClassifier } from '../../../../services/kg/integrations/ContactClassifier';
import type { ClassificationResult } from '../../../../services/kg/integrations/ContactClassifier';
import {
  extractContactsFromMessage,
  type ContactExtractionContext,
} from '../GmailContactExtractor';
import {
  updateProgressMetrics,
  handleGmailBatchError,
} from '../GmailScanHelpers';

/** Per-scan query parameters for a single processing pass. */
export interface PageQuery {
  afterTimestamp: string | null;
  labelIds?: string[];
}

/**
 * Mutable context shared with the owning GmailScanService instance. Methods
 * read live service state (cancel flag, progress, caches) so the extracted
 * loop behaves identically to the inlined version.
 */
export interface MessageProcessorContext {
  readonly gmailService: GmailService;
  readonly skipCache: GmailScanSkipCache;
  readonly companyExtractionService: CompanyExtractionService;
  readonly discoveredContacts: Map<string, DiscoveredContact>;
  readonly senderClassificationCache: Map<string, ClassificationResult>;
  readonly processedMessageIds: Set<string>;
  isCancelled(): boolean;
  getScanProgress(): ScanProgress | null;
  getUserEmail(): string | null;
  getContactClassifier(): ContactClassifier;
  requireAccessToken(integrationId: string): Promise<string>;
  emitProgress(): void;
  onClassificationCacheHit(): void;
}

/**
 * Story 5.12: Returns true once the cap-hit path has flipped status to
 * 'completed'. Wrapped in a function so TypeScript doesn't narrow
 * `scanProgress.status` across await boundaries.
 */
function isScanComplete(ctx: MessageProcessorContext): boolean {
  return ctx.getScanProgress()?.status === 'completed';
}

/** Drive the page-fetch loop for a single pass (unlabeled or SENT). */
export async function processAllMessages(
  ctx: MessageProcessorContext,
  integrationId: string,
  options: ScanOptions | undefined,
  pageQuery: PageQuery
): Promise<void> {
  const state = {
    pageToken: undefined as string | undefined,
    totalProcessed: 0,
    retryCount: 0,
    done: false,
  };

  do {
    if (ctx.isCancelled()) break;
    // Story 5.12: stop early when the cap was hit inside the previous batch.
    if (isScanComplete(ctx)) break;

    await runBatchIteration(ctx, integrationId, options, state, pageQuery);
  } while (
    !state.done &&
    state.pageToken &&
    !ctx.isCancelled() &&
    !isScanComplete(ctx)
  );
}

/** Story 5.12: single iteration of the page-fetch loop, extracted to keep
 * `processAllMessages` under the cognitive-complexity ceiling. */
async function runBatchIteration(
  ctx: MessageProcessorContext,
  integrationId: string,
  options: ScanOptions | undefined,
  state: {
    pageToken: string | undefined;
    totalProcessed: number;
    retryCount: number;
    done: boolean;
  },
  pageQuery: PageQuery
): Promise<void> {
  try {
    const processed = await processMessageBatch(ctx, {
      integrationId,
      pageToken: state.pageToken,
      totalProcessed: state.totalProcessed,
      options,
      pageQuery,
    });

    state.totalProcessed += processed.count;
    state.pageToken = processed.nextPageToken;
    state.retryCount = 0;

    // Story 5.12: cap hit inside the batch — do not fetch the next page.
    if (isScanComplete(ctx)) {
      state.done = true;
      return;
    }

    if (options?.max_emails && state.totalProcessed >= options.max_emails) {
      state.done = true;
    }
  } catch (error) {
    const shouldRetry = await handleGmailBatchError({
      error,
      retryCount: state.retryCount,
      integrationId,
      gmailService: ctx.gmailService,
      scanProgress: ctx.getScanProgress(),
      emitProgress: () => ctx.emitProgress(),
    });
    if (!shouldRetry) throw error;
    state.retryCount++;
  }
}

/** Parameters for processing one page of messages. */
interface BatchParams {
  integrationId: string;
  pageToken: string | undefined;
  totalProcessed: number;
  options: ScanOptions | undefined;
  pageQuery: PageQuery;
}

async function processMessageBatch(
  ctx: MessageProcessorContext,
  params: BatchParams
): Promise<{ count: number; nextPageToken?: string }> {
  const { integrationId, pageToken, totalProcessed, options, pageQuery } =
    params;
  const accessToken = await ctx.requireAccessToken(integrationId);

  const listResult = await fetchMessageList(accessToken, {
    pageToken,
    maxResults: GMAIL_SCAN_CONFIG.max_results,
    labelIds: pageQuery.labelIds,
  });

  if (!listResult.messages || listResult.messages.length === 0) {
    logger.info('GmailScanService: no messages found in batch', {
      pageToken,
      afterTimestamp: pageQuery.afterTimestamp,
      labelIds: pageQuery.labelIds,
    });
    return { count: 0 };
  }

  logger.info('GmailScanService: processing batch', {
    messageCount: listResult.messages.length,
    nextPageToken: !!listResult.nextPageToken,
  });

  const pageMetadata = await fetchBatchMetadata(
    accessToken,
    listResult.messages.map((m) => m.id),
    () => ctx.isCancelled()
  );

  // The `gmail.metadata` scope forbids `q=after:`, so the incremental window
  // is applied here instead — `internalDate` rides along with the metadata we
  // already fetched. Pages arrive newest-first, so a page with nothing left in
  // the window means we have run off the end and can stop paginating.
  const { messages: batchMetadata, reachedCutoff } = selectMessagesAfter(
    pageMetadata,
    pageQuery.afterTimestamp
  );

  if (reachedCutoff) {
    logger.info('GmailScanService: reached incremental cutoff, stopping', {
      afterTimestamp: pageQuery.afterTimestamp,
      labelIds: pageQuery.labelIds,
    });
  }

  const scanProgress = ctx.getScanProgress();
  const extractionCtx: ContactExtractionContext = {
    userEmail: ctx.getUserEmail(),
    scanProgress,
    discoveredContacts: ctx.discoveredContacts,
    skipCache: ctx.skipCache,
    companyExtractionService: ctx.companyExtractionService,
    // Story 5.12: inline classifier filters noise senders before they enter
    // `discoveredContacts`. Cache is reused across batches to avoid
    // re-classifying the same sender.
    classifier: ctx.getContactClassifier(),
    senderClassificationCache: ctx.senderClassificationCache,
    // Story 5.13: track cache hits so we can surface `llm_cache_hits` on
    // progress events. The counter increments even for stage-1-only hits
    // because the cache covers both stages — the field name is loose.
    onClassificationCacheHit: () => ctx.onClassificationCacheHit(),
    // Story 5.14: dedupe across the unlabeled + SENT passes.
    processedMessageIds: ctx.processedMessageIds,
  };
  for (const metadata of batchMetadata) {
    if (ctx.isCancelled()) break;
    await extractContactsFromMessage(metadata, extractionCtx);
  }

  if (scanProgress) {
    updateProgressMetrics(
      scanProgress,
      totalProcessed + listResult.messages.length,
      ctx.discoveredContacts
    );
    ctx.emitProgress();
  }

  // Story 5.12: honor the unique-sender cap. Once the cap is reached, flip
  // status to 'completed' and emit one final progress event. The outer loop
  // observes the status change and breaks before fetching the next page.
  if (
    options?.max_unique_senders &&
    scanProgress?.status === 'scanning' &&
    ctx.discoveredContacts.size >= options.max_unique_senders
  ) {
    scanProgress.status = 'completed';
    ctx.emitProgress();
    logger.info('GmailScanService: cap reached', {
      reason: 'unique_senders_cap',
      cap: options.max_unique_senders,
      discovered: ctx.discoveredContacts.size,
    });
    return {
      count: listResult.messages.length,
      nextPageToken: undefined,
    };
  }

  return {
    count: listResult.messages.length,
    // Suppressing the page token ends the pass — everything beyond this page
    // predates the incremental cutoff.
    nextPageToken: reachedCutoff ? undefined : listResult.nextPageToken,
  };
}
