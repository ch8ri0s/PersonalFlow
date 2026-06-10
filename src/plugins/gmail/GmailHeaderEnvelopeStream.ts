// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail Header Envelope Stream (Epic 46, Story 46.1).
 *
 * Maps already-fetchable Gmail message metadata into the source-agnostic
 * `EmailHeaderEnvelope` consumed by the email-metadata tag workflow. Lives
 * inside the Gmail plugin (commercial license boundary) — it depends on the
 * Gmail API client; the EUPL workflow only ever sees the envelope.
 *
 * Header-only (NFR-EM1): reads Subject / From / To / Cc — never the body,
 * snippet, attachments, or BCC.
 */

import type { EmailHeaderEnvelope, EmitHeadersOptions } from '../core/types';
import {
  fetchMessageList,
  fetchBatchMetadata,
} from './services/gmailApiClient';
import { parseEmailHeader } from './services/emailParser';
import type { GmailMessageMetadata } from './services/GmailScanService.types';

/** Default cap on messages scanned per run when no explicit limit is given. */
const DEFAULT_LIMIT = 200;
/** Gmail message-list page size cap. */
const PAGE_SIZE = 100;

function headerValue(message: GmailMessageMetadata, name: string): string {
  const lower = name.toLowerCase();
  const header = message.headers.find((h) => h.name.toLowerCase() === lower);
  return header?.value ?? '';
}

/** Gmail `internalDate` is epoch-millis as a string → ISO-8601 (empty on bad input). */
function internalDateToIso(internalDate?: string): string {
  if (!internalDate) return '';
  const ms = Number(internalDate);
  if (!Number.isFinite(ms)) return '';
  return new Date(ms).toISOString();
}

/** Pure mapper: Gmail metadata → header-only envelope. Addresses are lowercased. */
export function gmailMetadataToEnvelope(
  message: GmailMessageMetadata
): EmailHeaderEnvelope {
  const from = parseEmailHeader(headerValue(message, 'From'));
  return {
    messageId: message.id,
    internalDate: internalDateToIso(message.internal_date),
    subject: headerValue(message, 'Subject').trim(),
    fromEmail: from[0]?.email ?? '',
    toEmails: parseEmailHeader(headerValue(message, 'To')).map((a) => a.email),
    ccEmails: parseEmailHeader(headerValue(message, 'Cc')).map((a) => a.email),
    sourcePlugin: 'gmail',
  };
}

export interface GmailHeaderStreamDeps {
  /** Returns a valid Gmail access token, or null when not connected. */
  getAccessToken: () => Promise<string | null>;
  /** Injected for testability — defaults to the real API client. */
  fetchMessageList?: typeof fetchMessageList;
  fetchBatchMetadata?: typeof fetchBatchMetadata;
}

/**
 * Streams `EmailHeaderEnvelope`s by listing recent Gmail message ids and
 * batch-fetching their (now Subject-bearing) metadata. Re-uses the existing
 * Gmail OAuth + API client — no new scope, no body access.
 */
export class GmailHeaderEnvelopeStream {
  private readonly getAccessToken: () => Promise<string | null>;
  private readonly listMessages: typeof fetchMessageList;
  private readonly fetchBatch: typeof fetchBatchMetadata;

  constructor(deps: GmailHeaderStreamDeps) {
    this.getAccessToken = deps.getAccessToken;
    this.listMessages = deps.fetchMessageList ?? fetchMessageList;
    this.fetchBatch = deps.fetchBatchMetadata ?? fetchBatchMetadata;
  }

  async *iterate(
    options?: EmitHeadersOptions
  ): AsyncIterable<EmailHeaderEnvelope> {
    const token = await this.getAccessToken();
    if (!token) return; // not connected — yield nothing, raise nothing

    const limit = options?.limit ?? DEFAULT_LIMIT;
    const ids = await this.collectMessageIds(
      token,
      limit,
      options?.sinceInternalDate
    );
    if (ids.length === 0) return;

    const metadata = await this.fetchBatch(token, ids, () => false);
    for (const message of metadata) {
      yield gmailMetadataToEnvelope(message);
    }
  }

  private async collectMessageIds(
    token: string,
    limit: number,
    sinceInternalDate?: string
  ): Promise<string[]> {
    const ids: string[] = [];
    let pageToken: string | undefined;
    do {
      const remaining = limit - ids.length;
      const result = await this.listMessages(token, {
        pageToken,
        maxResults: Math.min(PAGE_SIZE, remaining),
        afterTimestamp: sinceInternalDate ?? null,
      });
      for (const message of result.messages) ids.push(message.id);
      pageToken = result.nextPageToken;
    } while (pageToken && ids.length < limit);
    return ids.slice(0, limit);
  }
}
