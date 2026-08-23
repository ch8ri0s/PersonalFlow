/**
 * Gmail `gmail.metadata` scope-compliance contract.
 *
 * Google rejects `users.messages.list` requests carrying a `q` parameter when
 * the caller holds only the `gmail.metadata` scope:
 *
 *   "Parameter cannot be used when accessing the api using the
 *    gmail.metadata scope."
 *   https://developers.google.com/gmail/api/reference/rest/v1/users.messages/list
 *
 * PersonalFLOW requests `gmail.metadata` (never `gmail.readonly`), so no code
 * path may send `q`. This used to be violated by incremental scans, which sent
 * `q=after:<epoch>` — the first scan passed (no cutoff) and every subsequent
 * incremental scan 400'd. These tests are the regression seal; they assert the
 * wire format directly rather than trusting a mocked SDK.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import {
  fetchMessageList,
  selectMessagesAfter,
} from '../../../../../src/plugins/gmail/services/gmailApiClient';
import type { GmailMessageMetadata } from '../../../../../src/plugins/gmail/services/GmailScanService.types';

const mockFetch = vi.fn();
globalThis.fetch = mockFetch as any;

function mockResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: 'OK',
    json: vi.fn().mockResolvedValue(body),
  } as any;
}

/** The URL string passed to the Nth fetch call. */
function fetchedUrl(callIndex = 0): string {
  return String(mockFetch.mock.calls[callIndex][0]);
}

function meta(id: string, internalDateMs: number): GmailMessageMetadata {
  return { id, headers: [], internal_date: String(internalDateMs) };
}

describe('gmail.metadata scope compliance — messages.list never sends `q`', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue(mockResponse({ messages: [] }));
  });

  it('omits `q` on a plain list request', async () => {
    await fetchMessageList('token');
    expect(fetchedUrl()).not.toMatch(/[?&]q=/);
  });

  it('omits `q` when paginating', async () => {
    await fetchMessageList('token', { pageToken: 'page-2' });
    const url = fetchedUrl();
    expect(url).toContain('pageToken=page-2');
    expect(url).not.toMatch(/[?&]q=/);
  });

  it('omits `q` when scoping the pass to a label', async () => {
    await fetchMessageList('token', { labelIds: ['SENT'] });
    const url = fetchedUrl();
    expect(url).toContain('labelIds=SENT');
    expect(url).not.toMatch(/[?&]q=/);
  });

  it('sends only scope-legal parameters', async () => {
    await fetchMessageList('token', {
      pageToken: 'p',
      maxResults: 25,
      labelIds: ['SENT'],
    });
    const params = new URL(fetchedUrl()).searchParams;
    const legal = new Set(['maxResults', 'pageToken', 'labelIds']);
    for (const key of params.keys()) {
      expect(legal.has(key)).toBe(true);
    }
  });
});

describe('selectMessagesAfter — client-side replacement for `q=after:`', () => {
  // Newest-first, matching Gmail's messages.list ordering.
  const cutoff = new Date('2026-03-01T00:00:00Z').toISOString();
  const newer = meta('newer', Date.parse('2026-03-05T00:00:00Z'));
  const older = meta('older', Date.parse('2026-02-01T00:00:00Z'));
  const atCutoff = meta('at', Date.parse('2026-03-01T00:00:00Z'));

  it('returns every message when there is no cutoff', () => {
    const result = selectMessagesAfter([newer, older], null);
    expect(result.messages.map((m) => m.id)).toEqual(['newer', 'older']);
    expect(result.reachedCutoff).toBe(false);
  });

  it('drops messages at or before the cutoff', () => {
    const result = selectMessagesAfter([newer, atCutoff, older], cutoff);
    expect(result.messages.map((m) => m.id)).toEqual(['newer']);
  });

  it('does not signal cutoff while the page still holds in-window messages', () => {
    const result = selectMessagesAfter([newer, older], cutoff);
    expect(result.reachedCutoff).toBe(false);
  });

  it('signals cutoff once the whole page predates it', () => {
    const result = selectMessagesAfter([older, atCutoff], cutoff);
    expect(result.messages).toEqual([]);
    expect(result.reachedCutoff).toBe(true);
  });

  it('does not signal cutoff on an empty page (no evidence either way)', () => {
    expect(selectMessagesAfter([], cutoff).reachedCutoff).toBe(false);
  });

  it('keeps messages whose internal_date is missing rather than dropping them', () => {
    const undated: GmailMessageMetadata = { id: 'undated', headers: [] };
    const result = selectMessagesAfter([undated, older], cutoff);
    expect(result.messages.map((m) => m.id)).toEqual(['undated']);
    // An undated message is in-window, so the page is not wholly past cutoff.
    expect(result.reachedCutoff).toBe(false);
  });

  it('tolerates out-of-order pages (uses the newest message, not the last)', () => {
    // Ordering jitter: an in-window message trails an out-of-window one.
    const result = selectMessagesAfter([older, newer], cutoff);
    expect(result.messages.map((m) => m.id)).toEqual(['newer']);
    expect(result.reachedCutoff).toBe(false);
  });

  it('ignores an unparseable internal_date rather than treating it as epoch 0', () => {
    const bad: GmailMessageMetadata = {
      id: 'bad',
      headers: [],
      internal_date: 'not-a-number',
    };
    const result = selectMessagesAfter([bad], cutoff);
    expect(result.messages.map((m) => m.id)).toEqual(['bad']);
    expect(result.reachedCutoff).toBe(false);
  });
});
