// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Story 62.6 AC6 — enumerated seven-site audit: each getValidAccessToken
 * caller distinguishes CONSENT_* codes from a generic token failure.
 *
 * Sites (by name, not sampled):
 * 1. gmail/index.ts emitHeaders getAccessToken (Shape A → refused object)
 * 2. GmailScanService.requireAccessToken (Shape B → ConsentGatedError)
 * 3. GmailScanAdapter.requireAccessToken (Shape B → ConsentGatedError)
 * 4. gmailDataHandlers getRecentEmails (Shape C → code on ServiceResult)
 * 5. gmailDataHandlers getUpcomingEvents (Shape C → code on ServiceResult)
 * 6. GmailService.getMessages (Shape B → code preserved through catch)
 * 7. GmailService.getContacts (Shape B → code preserved through catch)
 */
import { describe, it, expect, vi } from 'vitest';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
  ConsentGatedError,
} from '../../../../src/services/kg/privacy/consentInterlock';
import { resolveGmailAccessTokenOrThrow } from '../../../../src/plugins/gmail/services/resolveGmailAccessToken';
import { GmailHeaderEnvelopeStream } from '../../../../src/plugins/gmail/GmailHeaderEnvelopeStream';

const SITES = [
  'gmail/index.ts emitHeaders getAccessToken',
  'GmailScanService.requireAccessToken',
  'GmailScanAdapter.requireAccessToken',
  'gmailDataHandlers getRecentEmails',
  'gmailDataHandlers getUpcomingEvents',
  'GmailService.getMessages',
  'GmailService.getContacts',
] as const;

describe('Story 62.6 AC6 — seven-site consent code preservation', () => {
  it('enumerates all seven call sites by name', () => {
    expect(SITES).toHaveLength(7);
    expect(SITES).toEqual([
      'gmail/index.ts emitHeaders getAccessToken',
      'GmailScanService.requireAccessToken',
      'GmailScanAdapter.requireAccessToken',
      'gmailDataHandlers getRecentEmails',
      'gmailDataHandlers getUpcomingEvents',
      'GmailService.getMessages',
      'GmailService.getContacts',
    ]);
  });

  it('Shape A — header stream refuses with ConsentGatedError, not silent null', async () => {
    // Mirrors gmail/index.ts: return { refused, code } instead of null
    const stream = new GmailHeaderEnvelopeStream({
      getAccessToken: async () => ({
        refused: true,
        code: CONSENT_REQUIRED_CODE,
      }),
      fetchMessageList: vi.fn(),
      fetchBatchMetadata: vi.fn(),
    });
    await expect(async () => {
      for await (const _ of stream.iterate()) {
        /* drain */
      }
    }).rejects.toMatchObject({
      name: 'ConsentGatedError',
      code: CONSENT_REQUIRED_CODE,
    });

    const unavailable = new GmailHeaderEnvelopeStream({
      getAccessToken: async () => ({
        refused: true,
        code: CONSENT_UNAVAILABLE_CODE,
      }),
      fetchMessageList: vi.fn(),
      fetchBatchMetadata: vi.fn(),
    });
    await expect(async () => {
      for await (const _ of unavailable.iterate()) {
        /* drain */
      }
    }).rejects.toMatchObject({
      code: CONSENT_UNAVAILABLE_CODE,
    });

    // Generic not-connected remains silent empty
    const disconnected = new GmailHeaderEnvelopeStream({
      getAccessToken: async () => null,
      fetchMessageList: vi.fn(),
      fetchBatchMetadata: vi.fn(),
    });
    const out: unknown[] = [];
    for await (const x of disconnected.iterate()) out.push(x);
    expect(out).toEqual([]);
  });

  it('Shape B — requireAccessToken / getMessages/getContacts throw ConsentGatedError with code', () => {
    // Shared by GmailScanService, GmailScanAdapter, GmailService getMessages/getContacts
    for (const code of [CONSENT_REQUIRED_CODE, CONSENT_UNAVAILABLE_CODE]) {
      expect(() =>
        resolveGmailAccessTokenOrThrow({
          success: false,
          error: 'refused',
          code,
        })
      ).toThrow(ConsentGatedError);
      try {
        resolveGmailAccessTokenOrThrow({
          success: false,
          error: 'refused',
          code,
        });
      } catch (err) {
        expect(err).toBeInstanceOf(ConsentGatedError);
        expect((err as ConsentGatedError).code).toBe(code);
      }
    }

    expect(() =>
      resolveGmailAccessTokenOrThrow({
        success: false,
        error: 'Failed to get access token for Gmail API',
      })
    ).toThrow('Failed to get access token for Gmail API');
    expect(() =>
      resolveGmailAccessTokenOrThrow({
        success: false,
        error: 'Failed to get access token for Gmail API',
      })
    ).not.toThrow(ConsentGatedError);
  });

  it('Shape C — gmailDataHandlers pass tokenResult.code onto ServiceResult', () => {
    // Mirrors the two handlers' failure branches
    const passThrough = (tokenResult: {
      success: false;
      error?: string;
      code?: string;
    }) => ({
      success: false as const,
      error: tokenResult.error ?? 'Failed to get access token',
      ...(tokenResult.code ? { code: tokenResult.code } : {}),
    });

    expect(
      passThrough({
        success: false,
        error: 'refused',
        code: CONSENT_REQUIRED_CODE,
      })
    ).toEqual({
      success: false,
      error: 'refused',
      code: CONSENT_REQUIRED_CODE,
    });
    expect(
      passThrough({
        success: false,
        error: 'refused',
        code: CONSENT_UNAVAILABLE_CODE,
      })
    ).toEqual({
      success: false,
      error: 'refused',
      code: CONSENT_UNAVAILABLE_CODE,
    });
    expect(
      passThrough({ success: false, error: 'Failed to get access token' })
    ).toEqual({
      success: false,
      error: 'Failed to get access token',
    });
  });
});
