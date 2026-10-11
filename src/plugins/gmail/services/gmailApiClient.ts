// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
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

export interface MessageListResult {
  messages: Array<{ id: string; threadId?: string }>;
  nextPageToken?: string;
  resultSizeEstimate?: number;
}

/**
 * Build a typed Error for a non-OK Gmail API response, parsing the body
 * for a message/status detail when available. Logs the body on parse
 * success. Extracted from fetchMessageList to keep that function below
 * the complexity ceiling.
 */
async function buildGmailApiError(response: Response): Promise<Error> {
  let errorDetail = '';
  try {
    const body = await response.json();
    errorDetail = body?.error?.message || body?.error?.status || '';
    logger.error('Gmail API error response', {
      status: response.status,
      error: body?.error,
    });
  } catch {
    // ignore parse failure — fall through with empty detail
  }
  const detailSuffix = errorDetail ? ` — ${errorDetail}` : '';
  const message =
    response.status === 429
      ? 'Rate limit exceeded'
      : `Gmail API error: ${response.status} ${response.statusText}${detailSuffix}`;
  return Object.assign(new Error(message), { status: response.status });
}

/**
 * Fetch message list from Gmail API (IDs only).
 *
 * ⚠️ Scope constraint: PersonalFLOW holds `gmail.metadata`, under which Google
 * rejects the `q` search parameter outright ("Parameter cannot be used when
 * accessing the api using the gmail.metadata scope"). Do NOT reintroduce `q`
 * here — for date-bounded (incremental) scans, page newest-first and narrow
 * client-side with {@link selectMessagesAfter}, which reads `internalDate`
 * off the metadata this scope *does* permit.
 *
 * `labelIds` is a distinct parameter and remains legal under the scope.
 */
export async function fetchMessageList(
  accessToken: string,
  options?: {
    pageToken?: string;
    maxResults?: number;
    // Story 5.14: optional Gmail system labels (e.g. ['SENT']) so callers can
    // scope a pass to a specific folder. Allowed under `gmail.metadata` scope.
    labelIds?: string[];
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

  if (options?.labelIds) {
    for (const labelId of options.labelIds) {
      params.append('labelIds', labelId);
    }
  }

  const response = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/${GMAIL_SCAN_CONFIG.user_id}/messages?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!response.ok) {
    throw await buildGmailApiError(response);
  }

  return response.json() as Promise<MessageListResult>;
}

/** Outcome of narrowing one page of metadata to an incremental-scan window. */
export interface MessageWindowSelection {
  /** Messages strictly newer than the cutoff (all of them when no cutoff). */
  messages: GmailMessageMetadata[];
  /**
   * True when the page held messages but none were in-window — i.e. paging has
   * run off the end of the window. Since `messages.list` returns newest-first,
   * every later page is older still, so the caller should stop paginating.
   */
  reachedCutoff: boolean;
}

/**
 * Client-side replacement for the `q=after:<epoch>` filter that the
 * `gmail.metadata` scope forbids (see {@link fetchMessageList}).
 *
 * Applied to a page of *metadata* rather than to the list request, because
 * `messages.list` returns bare ids — `internalDate` only arrives with the
 * metadata fetch the scan already performs, so this costs no extra API calls.
 *
 * Deliberately conservative: a message with a missing or unparseable
 * `internalDate` is treated as in-window and kept. Dropping it would silently
 * lose a contact, whereas keeping it costs only a redundant upsert — and it
 * also prevents a page of undated messages from being mistaken for the end of
 * the window.
 */
export function selectMessagesAfter(
  page: GmailMessageMetadata[],
  afterTimestamp: string | null
): MessageWindowSelection {
  if (!afterTimestamp) {
    return { messages: page, reachedCutoff: false };
  }

  const cutoffMs = new Date(afterTimestamp).getTime();
  if (Number.isNaN(cutoffMs)) {
    // An unusable cutoff must not silently discard the whole mailbox.
    logger.warn('selectMessagesAfter: unparseable cutoff, keeping all', {
      afterTimestamp,
    });
    return { messages: page, reachedCutoff: false };
  }

  const messages = page.filter((message) => {
    const ms = Number(message.internal_date);
    if (!message.internal_date || Number.isNaN(ms)) return true;
    return ms > cutoffMs;
  });

  return {
    messages,
    // An empty page proves nothing — only a non-empty page that is entirely
    // out of window tells us we have paged past the cutoff.
    reachedCutoff: page.length > 0 && messages.length === 0,
  };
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
      `https://gmail.googleapis.com/gmail/v1/users/${GMAIL_SCAN_CONFIG.user_id}/messages/${encodeURIComponent(messageId)}?${params.toString()}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!response.ok) {
      if (response.status === 429 || response.status === 401) {
        throw Object.assign(
          new Error(
            response.status === 429
              ? 'Rate limit exceeded'
              : 'Authentication expired'
          ),
          { status: response.status }
        );
      }
      return null;
    }

    const data = (await response.json()) as Record<string, any>;

    return {
      id: data.id,
      thread_id: data.threadId,
      headers:
        data.payload?.headers?.map((h: { name: string; value: string }) => ({
          name: h.name,
          value: h.value,
        })) || [],
      internal_date: data.internalDate,
    };
  } catch (error) {
    if (isRateLimitError(error)) throw error;
    if (error instanceof Error) {
      logger.debug(`Failed to fetch metadata for message ${messageId}:`, {
        error: error.message,
      });
    }
    return null;
  }
}

/**
 * Collect results from Promise.allSettled, pushing fulfilled values into `out`
 * and re-throwing rate-limit / auth errors.  Non-critical rejections are
 * optionally logged when `debugLabel` is provided.
 */
function collectSettledResults<T>(
  settled: Array<{ status: string; value?: T | null; reason?: unknown }>,
  out: T[],
  debugLabel?: string
): void {
  for (const result of settled) {
    if (result.status === 'fulfilled' && result.value) {
      out.push(result.value);
    } else if (result.status === 'rejected') {
      if (isRateLimitError(result.reason) || isAuthError(result.reason)) {
        throw result.reason;
      }
      if (debugLabel) {
        logger.debug(`${debugLabel}:`, {
          error:
            result.reason instanceof Error
              ? result.reason.message
              : String(result.reason),
        });
      }
    }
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
    const promises = batch.map((id) => fetchMessageMetadata(accessToken, id));

    const settled = await Promise.allSettled(promises);
    collectSettledResults(
      settled,
      results,
      'Failed to fetch message metadata in batch'
    );
  }

  return results;
}

/**
 * Email snippet returned by the recent emails preview
 */
export interface EmailSnippet {
  id: string;
  subject: string;
  from: string;
  date: string;
}

/**
 * Calendar event returned by the upcoming events preview
 */
export interface CalendarEvent {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
}

/** Throw a typed API error for critical HTTP status codes (429, 401). */
function throwIfCriticalStatus(status: number): void {
  if (status === 429) {
    throw Object.assign(new Error('Rate limit exceeded'), { status: 429 });
  }
  if (status === 401) {
    throw Object.assign(new Error('Authentication expired'), { status: 401 });
  }
}

/** Fetch email snippet metadata for a single message ID. */
async function fetchEmailSnippet(
  accessToken: string,
  messageId: string
): Promise<EmailSnippet | null> {
  const metaParams = new URLSearchParams({ format: 'metadata' });
  metaParams.append('metadataHeaders', 'Subject');
  metaParams.append('metadataHeaders', 'From');
  metaParams.append('metadataHeaders', 'Date');

  const metaResponse = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/${GMAIL_SCAN_CONFIG.user_id}/messages/${messageId}?${metaParams.toString()}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (!metaResponse.ok) {
    throwIfCriticalStatus(metaResponse.status);
    return null;
  }

  const data = (await metaResponse.json()) as Record<string, any>;
  const headers: Array<{ name: string; value: string }> =
    data.payload?.headers || [];

  const getHeader = (name: string): string =>
    headers.find((h) => h.name === name)?.value || '';

  return {
    id: data.id,
    subject: getHeader('Subject') || '(No subject)',
    from: getHeader('From'),
    date:
      getHeader('Date') ||
      (data.internalDate
        ? new Date(parseInt(data.internalDate, 10)).toISOString()
        : ''),
  };
}

/**
 * Fetch recent emails with subject/from/date for connection preview.
 * Uses snippet format to avoid fetching message bodies (privacy-first).
 */
export async function fetchRecentEmails(
  accessToken: string,
  limit: number = 5
): Promise<EmailSnippet[]> {
  if (!accessToken || typeof accessToken !== 'string') {
    throw new Error('Invalid access token: token must be a non-empty string');
  }

  // 1. Get message IDs
  const listParams = new URLSearchParams({
    maxResults: String(limit),
  });

  const listResponse = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/${GMAIL_SCAN_CONFIG.user_id}/messages?${listParams.toString()}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (!listResponse.ok) {
    throwIfCriticalStatus(listResponse.status);
    throw new Error(
      `Gmail API error: ${listResponse.status} ${listResponse.statusText}`
    );
  }

  const listData = (await listResponse.json()) as {
    messages?: Array<{ id: string }>;
  };

  if (!listData.messages || listData.messages.length === 0) {
    return [];
  }

  // 2. Fetch metadata for each message (Subject, From, Date)
  const emails: EmailSnippet[] = [];
  const BATCH_SIZE = 5;

  for (let i = 0; i < listData.messages.length; i += BATCH_SIZE) {
    const batch = listData.messages.slice(i, i + BATCH_SIZE);
    const settled = await Promise.allSettled(
      batch.map((msg) => fetchEmailSnippet(accessToken, msg.id))
    );
    collectSettledResults(settled, emails);
  }

  return emails;
}

/**
 * Fetch upcoming calendar events from Google Calendar API.
 * Requires `calendar.events.readonly` OAuth scope (narrower than the legacy
 * `calendar.readonly` since this only reads events on a known calendar id
 * — no calendar-list discovery).
 */
export async function fetchUpcomingEvents(
  accessToken: string,
  limit: number = 5
): Promise<CalendarEvent[]> {
  if (!accessToken || typeof accessToken !== 'string') {
    throw new Error('Invalid access token: token must be a non-empty string');
  }

  const params = new URLSearchParams({
    maxResults: String(limit),
    timeMin: new Date().toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
  });

  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (!response.ok) {
    if (response.status === 429) {
      throw Object.assign(new Error('Rate limit exceeded'), { status: 429 });
    }
    if (response.status === 403) {
      throw Object.assign(
        new Error(
          'Calendar access not authorized. Re-connect Gmail to grant calendar permissions.'
        ),
        { status: 403 }
      );
    }
    throw new Error(
      `Calendar API error: ${response.status} ${response.statusText}`
    );
  }

  const data = (await response.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
      location?: string;
    }>;
  };

  if (!data.items) return [];

  return data.items.map((item) => ({
    id: item.id,
    summary: item.summary || '(No title)',
    start: item.start?.dateTime || item.start?.date || '',
    end: item.end?.dateTime || item.end?.date || '',
    location: item.location,
  }));
}

/**
 * Check if an error is a rate limit error
 */
export function isRateLimitError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error as Error & { status?: number }).status === 429
  );
}

/**
 * Check if an error is an authentication error (401)
 */
export function isAuthError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error as Error & { status?: number }).status === 401
  );
}
