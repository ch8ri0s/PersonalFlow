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
  selectMessagesAfter,
} from './services/gmailApiClient';
import { parseEmailHeader } from './services/emailParser';
import type { GmailMessageMetadata } from './services/GmailScanService.types';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
  ConsentGatedError,
} from '../../services/kg/privacy/consentInterlock';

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
  /**
   * Returns a valid Gmail access token, `null` when not connected, or a
   * `{ refused, code }` object when the consent gate refuses (Story 62.6 AC6).
   * Widened locally so `plugins/core/types.ts` stays untouched.
   */
  getAccessToken: () => Promise<GmailAccessTokenOrRefusal>;
  /** Injected for testability — defaults to the real API client. */
  fetchMessageList?: typeof fetchMessageList;
  fetchBatchMetadata?: typeof fetchBatchMetadata;
}

/** Token, not-connected, or consent refusal (Story 62.6 Shape A). */
export type GmailAccessTokenOrRefusal =
  | string
  | null
  | { refused: true; code: string };

/**
 * Resolve Shape A token result: null → skip; refusal → throw ConsentGatedError;
 * string → token.
 */
function requireStreamAccessToken(
  tokenOrRefusal: GmailAccessTokenOrRefusal
): string | null {
  if (tokenOrRefusal === null) return null;
  if (typeof tokenOrRefusal === 'string') return tokenOrRefusal;
  throw new ConsentGatedError(
    tokenOrRefusal.code === CONSENT_UNAVAILABLE_CODE
      ? CONSENT_UNAVAILABLE_CODE
      : CONSENT_REQUIRED_CODE,
    tokenOrRefusal.code === CONSENT_UNAVAILABLE_CODE
      ? 'Gmail consent store unavailable'
      : 'Gmail consent required'
  );
}

/**
 * Streams `EmailHeaderEnvelope`s by listing recent Gmail message ids and
 * batch-fetching their (now Subject-bearing) metadata. Re-uses the existing
 * Gmail OAuth + API client — no new scope, no body access.
 */
export class GmailHeaderEnvelopeStream {
  private readonly getAccessToken: () => Promise<GmailAccessTokenOrRefusal>;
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
    const token = requireStreamAccessToken(await this.getAccessToken());
    if (token === null) return; // not connected — yield nothing, raise nothing

    const limit = options?.limit ?? DEFAULT_LIMIT;
    const since = options?.sinceInternalDate ?? null;

    // Walks page-by-page rather than collecting every id up front: the
    // `gmail.metadata` scope forbids `q=after:`, so the `sinceInternalDate`
    // window can only be applied once `internalDate` arrives with the
    // metadata. Fetching metadata per page lets us stop as soon as a page
    // falls entirely outside the window instead of paging the whole mailbox.
    let emitted = 0;
    let pageToken: string | undefined;
    do {
      const result = await this.listMessages(token, {
        pageToken,
        maxResults: Math.min(PAGE_SIZE, limit - emitted),
      });
      if (result.messages.length === 0) return;

      const metadata = await this.fetchBatch(
        token,
        result.messages.map((m) => m.id),
        () => false
      );
      const { messages, reachedCutoff } = selectMessagesAfter(metadata, since);

      for (const message of messages) {
        if (emitted >= limit) return;
        yield gmailMetadataToEnvelope(message);
        emitted++;
      }

      // Newest-first ordering: nothing in-window on this page means every
      // later page is older still.
      if (reachedCutoff) return;
      pageToken = result.nextPageToken;
    } while (pageToken && emitted < limit);
  }
}
