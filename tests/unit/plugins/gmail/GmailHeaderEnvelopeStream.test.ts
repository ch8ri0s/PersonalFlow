// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
import { describe, it, expect, vi } from 'vitest';
import {
  gmailMetadataToEnvelope,
  GmailHeaderEnvelopeStream,
} from '../../../../src/plugins/gmail/GmailHeaderEnvelopeStream';
import type { GmailMessageMetadata } from '../../../../src/plugins/gmail/services/GmailScanService.types';
import type { EmailHeaderEnvelope } from '../../../../src/plugins/core/types';
import { CONSENT_REQUIRED_CODE } from '../../../../src/services/kg/privacy/consentInterlock';

function meta(
  headers: Array<[string, string]>,
  internalDate = '1717200000000'
): GmailMessageMetadata {
  return {
    id: 'msg-1',
    internal_date: internalDate,
    headers: headers.map(([name, value]) => ({ name, value })),
  };
}

async function collect<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
}

describe('gmailMetadataToEnvelope', () => {
  it('maps Subject/From/To/Cc into a header-only envelope', () => {
    const env = gmailMetadataToEnvelope(
      meta([
        ['Subject', 'Re: Project Falcon'],
        ['From', 'Alice <Alice@Acme.com>'],
        ['To', 'Bob <bob@acme.com>, carol@acme.com'],
        ['Cc', 'Dave <Dave@Acme.com>'],
      ])
    );
    expect(env.subject).toBe('Re: Project Falcon');
    expect(env.fromEmail).toBe('alice@acme.com');
    expect(env.toEmails).toEqual(['bob@acme.com', 'carol@acme.com']);
    expect(env.ccEmails).toEqual(['dave@acme.com']);
    expect(env.sourcePlugin).toBe('gmail');
    expect(env.messageId).toBe('msg-1');
  });

  it('converts internal_date (epoch ms) to ISO-8601', () => {
    const env = gmailMetadataToEnvelope(
      meta([['Subject', 'x']], '1717200000000')
    );
    expect(env.internalDate).toBe(new Date(1717200000000).toISOString());
  });

  it('defaults missing headers to empty string / empty arrays', () => {
    const env = gmailMetadataToEnvelope(meta([], 'not-a-number'));
    expect(env.subject).toBe('');
    expect(env.fromEmail).toBe('');
    expect(env.toEmails).toEqual([]);
    expect(env.ccEmails).toEqual([]);
    expect(env.internalDate).toBe('');
  });

  it('is case-insensitive on header names', () => {
    const env = gmailMetadataToEnvelope(meta([['subject', 'Lower header']]));
    expect(env.subject).toBe('Lower header');
  });

  it('never includes a BCC field', () => {
    const env = gmailMetadataToEnvelope(
      meta([['Bcc', 'hidden@acme.com']])
    ) as EmailHeaderEnvelope & { bccEmails?: unknown };
    expect('bccEmails' in env).toBe(false);
    expect(JSON.stringify(env)).not.toContain('hidden@acme.com');
  });
});

describe('GmailHeaderEnvelopeStream', () => {
  it('yields nothing when there is no access token', async () => {
    const stream = new GmailHeaderEnvelopeStream({
      getAccessToken: async () => null,
      fetchMessageList: vi.fn(),
      fetchBatchMetadata: vi.fn(),
    });
    expect(await collect(stream.iterate())).toEqual([]);
  });

  it('throws ConsentGatedError when the token getter reports a consent refusal', async () => {
    const stream = new GmailHeaderEnvelopeStream({
      getAccessToken: async () => ({
        refused: true,
        code: CONSENT_REQUIRED_CODE,
      }),
      fetchMessageList: vi.fn(),
      fetchBatchMetadata: vi.fn(),
    });
    await expect(collect(stream.iterate())).rejects.toMatchObject({
      name: 'ConsentGatedError',
      code: CONSENT_REQUIRED_CODE,
    });
  });

  it('lists ids then batch-fetches and maps to envelopes', async () => {
    const fetchMessageList = vi.fn(async () => ({
      messages: [{ id: 'a' }, { id: 'b' }],
    }));
    const fetchBatchMetadata = vi.fn(async () => [
      meta([
        ['Subject', 'Project Falcon'],
        ['From', 'a@x.com'],
      ]),
    ]);
    const stream = new GmailHeaderEnvelopeStream({
      getAccessToken: async () => 'tok',
      fetchMessageList,
      fetchBatchMetadata,
    });
    const envs = await collect(stream.iterate({ limit: 2 }));
    expect(fetchBatchMetadata).toHaveBeenCalledWith(
      'tok',
      ['a', 'b'],
      expect.any(Function)
    );
    expect(envs).toHaveLength(1);
    expect(envs[0].subject).toBe('Project Falcon');
  });

  it('respects the limit across pages', async () => {
    const fetchMessageList = vi.fn(
      async (_t: string, opts?: { pageToken?: string }) =>
        opts?.pageToken
          ? { messages: [{ id: 'c' }] }
          : { messages: [{ id: 'a' }, { id: 'b' }], nextPageToken: 'p2' }
    );
    const fetchBatchMetadata = vi.fn(async (_t: string, ids: string[]) =>
      ids.map(() => meta([['Subject', 'x']]))
    );
    const stream = new GmailHeaderEnvelopeStream({
      getAccessToken: async () => 'tok',
      fetchMessageList,
      fetchBatchMetadata,
    });
    await collect(stream.iterate({ limit: 2 }));
    // Only the first page was needed to reach the limit of 2.
    expect(fetchMessageList).toHaveBeenCalledTimes(1);
    expect(fetchBatchMetadata).toHaveBeenCalledWith(
      'tok',
      ['a', 'b'],
      expect.any(Function)
    );
  });
});
