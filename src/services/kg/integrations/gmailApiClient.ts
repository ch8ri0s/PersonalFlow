/**
 * Gmail API Client
 * Story 5.2: Discover Contacts from Gmail
 *
 * Low-level Gmail API fetch functions for scanning.
 * Privacy-first: Uses metadata-only format for all message fetches.
 */

import { logger } from '../../../utils/logger';
import type { GmailMessageMetadata } from './GmailScanService.types';
import { GMAIL_SCAN_CONFIG } from './GmailScanService.types';

// Import fetch for Node.js environment (Electron main process)
import fetch from 'node-fetch';

export interface MessageListResult {
  messages: Array<{ id: string; threadId?: string }>;
  nextPageToken?: string;
  resultSizeEstimate?: number;
}

/**
 * Fetch message list from Gmail API (IDs only)
 */
export async function fetchMessageList(
  accessToken: string,
  options?: {
    pageToken?: string;
    maxResults?: number;
    afterTimestamp?: string | null;
  }
): Promise<MessageListResult> {
  if (!accessToken || typeof accessToken !== 'string') {
    throw new Error('Invalid access token: token must be a non-empty string');
  }

  const params = new URLSearchParams({
    maxResults: String(options?.maxResults || GMAIL_SCAN_CONFIG.max_results),
  });

  if (options?.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  if (options?.afterTimestamp) {
    const afterDate = new Date(options.afterTimestamp);
    const afterEpochSec = Math.floor(afterDate.getTime() / 1000);
    params.set('q', `after:${afterEpochSec}`);
  }

  const response = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/${GMAIL_SCAN_CONFIG.user_id}/messages?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!response.ok) {
    if (response.status === 429) {
      throw Object.assign(new Error('Rate limit exceeded'), { status: 429 });
    }
    throw new Error(
      `Gmail API error: ${response.status} ${response.statusText}`
    );
  }

  return response.json() as Promise<MessageListResult>;
}

/**
 * Fetch metadata for a single message (headers only, no body)
 */
export async function fetchMessageMetadata(
  accessToken: string,
  messageId: string
): Promise<GmailMessageMetadata | null> {
  try {
    const params = new URLSearchParams({
      format: GMAIL_SCAN_CONFIG.format,
    });

    for (const header of GMAIL_SCAN_CONFIG.metadata_headers) {
      params.append('metadataHeaders', header);
    }

    const response = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/${GMAIL_SCAN_CONFIG.user_id}/messages/${messageId}?${params.toString()}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!response.ok) {
      if (response.status === 429) {
        throw Object.assign(new Error('Rate limit exceeded'), { status: 429 });
      }
      return null;
    }

    const data = (await response.json()) as Record<string, any>;

    return {
      id: data.id,
      thread_id: data.threadId,
      headers:
        data.payload?.headers?.map(
          (h: { name: string; value: string }) => ({
            name: h.name,
            value: h.value,
          })
        ) || [],
      internal_date: data.internalDate,
    };
  } catch (error) {
    if (isRateLimitError(error)) throw error;
    if (error instanceof Error) {
      logger.debug(
        `Failed to fetch metadata for message ${messageId}:`,
        { error: error.message }
      );
    }
    return null;
  }
}

/**
 * Fetch metadata for a batch of message IDs with concurrency control
 */
export async function fetchBatchMetadata(
  accessToken: string,
  messageIds: string[],
  isCancelled: () => boolean
): Promise<GmailMessageMetadata[]> {
  const results: GmailMessageMetadata[] = [];
  const BATCH_SIZE = 10;

  for (let i = 0; i < messageIds.length; i += BATCH_SIZE) {
    if (isCancelled()) break;

    const batch = messageIds.slice(i, i + BATCH_SIZE);
    const promises = batch.map((id) =>
      fetchMessageMetadata(accessToken, id)
    );

    const batchResults = await Promise.allSettled(promises);
    for (const result of batchResults) {
      if (result.status === 'fulfilled' && result.value) {
        results.push(result.value);
      } else if (result.status === 'rejected') {
        logger.debug('Failed to fetch message metadata in batch:', {
          error: result.reason instanceof Error ? result.reason.message : String(result.reason),
        });
      }
    }
  }

  return results;
}

/**
 * Check if an error is a rate limit error
 */
export function isRateLimitError(error: unknown): boolean {
  return (
    error instanceof Error &&
    ((error as any).status === 429 ||
      error.message.includes('Rate limit') ||
      error.message.includes('429'))
  );
}
