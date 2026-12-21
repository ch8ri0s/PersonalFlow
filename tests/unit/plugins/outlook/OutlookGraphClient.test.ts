// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * OutlookGraphClient — Story 54.2: paging, the 4-slot limiter, Retry-After
 * on 429/503 (honoured in full; over 5 minutes fails as throttled), capped
 * exponential backoff with jitter, per-request timeouts, `GraphGoneError`,
 * `Prefer: IdType="ImmutableId"` on every request, unreadable bodies, and
 * the Graph-root URL guard.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  DEFAULT_MAX_PAGES_PER_WALK,
  GRAPH_BASE_URL,
  GRAPH_IMMUTABLE_ID_PREFER,
  GRAPH_INVALID_RESPONSE_CODE,
  GraphGoneError,
  GraphRequestError,
  GraphThrottledError,
  MAX_RETRY_AFTER_MS,
  OUTLOOK_DEFAULT_FOLDER_PROBE_PATH,
  GRAPH_PHOTO_TOO_LARGE_CODE,
  MAX_PHOTO_BYTES,
  OutlookGraphClient,
  childFoldersPath,
  contactFolderPath,
  contactPhotoPath,
  parseRetryAfterMs,
  toGraphUrl,
} from '../../../../src/plugins/outlook/services/graph/OutlookGraphClient';
import { OUTLOOK_CONTACT_SELECT } from '../../../../src/plugins/outlook/sync/outlookContactMapper';

const DELTA_PATH = '/me/contactFolders/F1/contacts/delta';

function json(
  status: number,
  body: unknown,
  headers: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function makeClient(
  fetchImpl: (url: string, init?: RequestInit) => Promise<Response>,
  overrides: Partial<ConstructorParameters<typeof OutlookGraphClient>[0]> = {}
) {
  const sleep = vi.fn(async (_ms: number) => {});
  const getAccessToken = vi.fn(async () => 'token-1');
  const client = new OutlookGraphClient({
    getAccessToken,
    fetchImpl: fetchImpl as typeof fetch,
    sleep,
    random: () => 0.5,
    baseBackoffMs: 100,
    maxBackoffMs: 10_000,
    maxRetries: 3,
    ...overrides,
  });
  return { client, sleep, getAccessToken };
}

async function collect(client: OutlookGraphClient, url: string) {
  const pages = [];
  for await (const page of client.getPaged(url)) pages.push(page);
  return pages;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('getPaged', () => {
  it('follows @odata.nextLink to the deltaLink with a bearer token on every request', async () => {
    const fetchImpl = vi.fn(async (url: string) =>
      url.endsWith(DELTA_PATH)
        ? json(200, {
            value: [{ id: 'a' }],
            '@odata.nextLink': `${GRAPH_BASE_URL}/next`,
          })
        : json(200, {
            value: [{ id: 'b' }],
            '@odata.deltaLink': `${GRAPH_BASE_URL}/delta`,
          })
    );
    const { client } = makeClient(fetchImpl);

    const pages = await collect(client, DELTA_PATH);

    expect(pages).toEqual([
      { value: [{ id: 'a' }], nextLink: `${GRAPH_BASE_URL}/next` },
      { value: [{ id: 'b' }], deltaLink: `${GRAPH_BASE_URL}/delta` },
    ]);
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      `${GRAPH_BASE_URL}${DELTA_PATH}`,
      `${GRAPH_BASE_URL}/next`,
    ]);
    for (const [, init] of fetchImpl.mock.calls as unknown as Array<
      [string, RequestInit]
    >) {
      expect(init.headers).toMatchObject({
        Authorization: 'Bearer token-1',
        Prefer: GRAPH_IMMUTABLE_ID_PREFER,
      });
      expect(init.signal).toBeInstanceOf(AbortSignal);
    }
    expect(GRAPH_IMMUTABLE_ID_PREFER).toBe('IdType="ImmutableId"');
  });

  it('refuses to follow a link off the Graph v1.0 root (the token never leaves Graph)', async () => {
    const fetchImpl = vi.fn(async () =>
      json(200, { value: [], '@odata.nextLink': 'https://evil.example.com/x' })
    );
    const { client } = makeClient(fetchImpl);

    await expect(collect(client, DELTA_PATH)).rejects.toThrow(
      /outside the Microsoft Graph/
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(() =>
      toGraphUrl('https://graph.microsoft.com.evil.io/v1.0/x')
    ).toThrow();
    expect(() => toGraphUrl('https://graph.microsoft.com/beta/me')).toThrow();
  });

  it('a nextLink that repeats an already-followed link is malformed (the walk never loops)', async () => {
    let calls = 0;
    const fetchImpl = vi.fn(async (url: string) => {
      calls += 1;
      // Safety stop so an unguarded walk ends instead of hanging the suite.
      if (calls >= 10) {
        return json(200, {
          value: [],
          '@odata.deltaLink': `${GRAPH_BASE_URL}/d`,
        });
      }
      return url.endsWith(DELTA_PATH)
        ? json(200, {
            value: [{ id: 'a' }],
            '@odata.nextLink': `${GRAPH_BASE_URL}/p2`,
          })
        : json(200, {
            value: [{ id: 'b' }],
            // Back to the first page (absolute form of the relative start).
            '@odata.nextLink': `${GRAPH_BASE_URL}${DELTA_PATH}`,
          });
    });
    const { client } = makeClient(fetchImpl);

    await expect(collect(client, DELTA_PATH)).rejects.toMatchObject({
      code: GRAPH_INVALID_RESPONSE_CODE,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('an endless chain of distinct nextLinks fails at the page cap; a walk of exactly the cap completes', async () => {
    let calls = 0;
    const endless = vi.fn(async () => {
      calls += 1;
      // Safety stop so an uncapped walk ends instead of hanging the suite.
      if (calls >= 50) {
        return json(200, {
          value: [],
          '@odata.deltaLink': `${GRAPH_BASE_URL}/d`,
        });
      }
      return json(200, {
        value: [],
        '@odata.nextLink': `${GRAPH_BASE_URL}/p${calls + 1}`,
      });
    });
    const capped = makeClient(endless, { maxPages: 3 });

    await expect(collect(capped.client, DELTA_PATH)).rejects.toMatchObject({
      code: GRAPH_INVALID_RESPONSE_CODE,
    });
    expect(endless).toHaveBeenCalledTimes(3);

    const exact = vi.fn(async (url: string) =>
      url.endsWith('/p3')
        ? json(200, { value: [], '@odata.deltaLink': `${GRAPH_BASE_URL}/d` })
        : json(200, {
            value: [],
            '@odata.nextLink': url.endsWith(DELTA_PATH)
              ? `${GRAPH_BASE_URL}/p2`
              : `${GRAPH_BASE_URL}/p3`,
          })
    );
    const atCap = makeClient(exact, { maxPages: 3 });
    expect(await collect(atCap.client, DELTA_PATH)).toHaveLength(3);
  });

  it('the default page cap never cuts a long backlog short', () => {
    expect(DEFAULT_MAX_PAGES_PER_WALK).toBeGreaterThanOrEqual(100_000);
  });
});

describe('throttling and retries', () => {
  it.each([429, 503])(
    '%i with Retry-After: 2 waits 2 s, then retries',
    async (status) => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(json(status, {}, { 'Retry-After': '2' }))
        .mockResolvedValueOnce(
          json(200, { value: [], '@odata.deltaLink': `${GRAPH_BASE_URL}/d` })
        );
      const { client, sleep } = makeClient(fetchImpl);

      await collect(client, DELTA_PATH);

      expect(sleep).toHaveBeenCalledWith(2000);
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    }
  );

  it('honours an HTTP-date Retry-After', () => {
    const now = Date.parse('2026-10-09T10:00:00Z');
    expect(parseRetryAfterMs('Fri, 09 Oct 2026 10:00:05 GMT', now)).toBe(5000);
    expect(parseRetryAfterMs('garbage', now)).toBeNull();
    expect(parseRetryAfterMs(null, now)).toBeNull();
  });

  it('never retries before Retry-After elapses — even past maxBackoffMs', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json(429, {}, { 'Retry-After': '120' }))
      .mockResolvedValueOnce(
        json(200, { value: [], '@odata.deltaLink': `${GRAPH_BASE_URL}/d` })
      );
    const { client, sleep } = makeClient(fetchImpl); // maxBackoffMs 10 s
    await collect(client, DELTA_PATH);
    expect(sleep).toHaveBeenCalledWith(120_000);
  });

  it('waits exactly the 5-minute ceiling; a longer Retry-After fails as throttled without waiting', async () => {
    const atCeiling = vi
      .fn()
      .mockResolvedValueOnce(json(503, {}, { 'Retry-After': '300' }))
      .mockResolvedValueOnce(
        json(200, { value: [], '@odata.deltaLink': `${GRAPH_BASE_URL}/d` })
      );
    const ceiling = makeClient(atCeiling);
    await collect(ceiling.client, DELTA_PATH);
    expect(ceiling.sleep).toHaveBeenCalledWith(MAX_RETRY_AFTER_MS);

    const fetchImpl = vi.fn(async () =>
      json(
        429,
        { error: { code: 'TooManyRequests' } },
        { 'Retry-After': '301' }
      )
    );
    const { client, sleep } = makeClient(fetchImpl);

    const error = await collect(client, DELTA_PATH).catch((e) => e);

    expect(error).toBeInstanceOf(GraphThrottledError);
    expect(error).toBeInstanceOf(GraphRequestError);
    expect(error).toMatchObject({ status: 429, retryAfterMs: 301_000 });
    expect(error.message).toMatch(/throttling/);
    expect(sleep).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('5xx and network failures back off exponentially with jitter, capped', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json(500, {}))
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(json(502, {}))
      .mockResolvedValueOnce(
        json(200, { value: [], '@odata.deltaLink': `${GRAPH_BASE_URL}/d` })
      );
    const { client, sleep } = makeClient(fetchImpl, { random: () => 1 });

    await collect(client, DELTA_PATH);

    // base 100 → 100, 200, 400 (random()=1 → the full exponential value).
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([100, 200, 400]);
  });

  it('jitter keeps every delay in the upper half of the exponential step', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json(500, {}))
      .mockResolvedValueOnce(
        json(200, { value: [], '@odata.deltaLink': `${GRAPH_BASE_URL}/d` })
      );
    const { client, sleep } = makeClient(fetchImpl, { random: () => 0 });
    await collect(client, DELTA_PATH);
    expect(sleep).toHaveBeenCalledWith(50);
  });

  it('exhausted retries fail the request (the run then saves no cursor)', async () => {
    const fetchImpl = vi.fn(async () => json(429, {}, { 'Retry-After': '1' }));
    const { client } = makeClient(fetchImpl);

    const error = await collect(client, DELTA_PATH).catch((e) => e);

    expect(error).toBeInstanceOf(GraphRequestError);
    expect(error.status).toBe(429);
    expect(fetchImpl).toHaveBeenCalledTimes(4); // 1 + maxRetries
  });

  it('a non-retryable status (401) fails at once', async () => {
    const fetchImpl = vi.fn(async () =>
      json(401, { error: { code: 'InvalidAuthenticationToken' } })
    );
    const { client, sleep } = makeClient(fetchImpl);

    const error = await collect(client, DELTA_PATH).catch((e) => e);
    expect(error).toBeInstanceOf(GraphRequestError);
    expect(error.code).toBe('InvalidAuthenticationToken');
    expect(sleep).not.toHaveBeenCalled();
  });

  it('a token failure propagates without a retry', async () => {
    const fetchImpl = vi.fn();
    const { client } = makeClient(fetchImpl, {
      getAccessToken: async () => {
        throw new Error('consent refused');
      },
    });
    await expect(collect(client, DELTA_PATH)).rejects.toThrow(
      'consent refused'
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('expired delta links', () => {
  it.each([
    ['410 Gone', json(410, { error: { code: 'SyncStateNotFound' } })],
    ['410 without a body code', json(410, {})],
    ['syncStateNotFound', json(400, { error: { code: 'syncStateNotFound' } })],
    ['resyncRequired', json(400, { error: { code: 'resyncRequired' } })],
  ])('%s raises GraphGoneError without retrying', async (_label, response) => {
    const fetchImpl = vi.fn(async () => response);
    const { client, sleep } = makeClient(fetchImpl);

    await expect(collect(client, DELTA_PATH)).rejects.toBeInstanceOf(
      GraphGoneError
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});

describe('getContact', () => {
  it('requests /me/contacts/{id} with the manifest $select', async () => {
    const fetchImpl = vi.fn(async () =>
      json(200, { id: 'a/b', givenName: 'Ada' })
    );
    const { client } = makeClient(fetchImpl);

    expect(await client.getContact('a/b')).toEqual({
      id: 'a/b',
      givenName: 'Ada',
    });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(
      `${GRAPH_BASE_URL}/me/contacts/a%2Fb?$select=${OUTLOOK_CONTACT_SELECT}`
    );
    expect(init.headers).toMatchObject({ Prefer: GRAPH_IMMUTABLE_ID_PREFER });
  });

  it('answers null on 404 (the caller treats it as removed)', async () => {
    const fetchImpl = vi.fn(async () =>
      json(404, { error: { code: 'ErrorItemNotFound' } })
    );
    const { client } = makeClient(fetchImpl);
    expect(await client.getContact('gone')).toBeNull();
  });

  it('a body without an id is an error, never "removed"', async () => {
    const fetchImpl = vi.fn(async () => json(200, { givenName: 'Ada' }));
    const { client } = makeClient(fetchImpl);

    const error = await client.getContact('a').catch((e) => e);

    expect(error).toBeInstanceOf(GraphRequestError);
    expect(error.code).toBe(GRAPH_INVALID_RESPONSE_CODE);
  });

  it.each([
    [
      'an unreadable 2xx body',
      () => new Response('{"id": "trunc', { status: 200 }),
    ],
    ['a 500', () => json(500, {})],
  ])(
    '%s that never clears throws instead of answering null',
    async (_label, make) => {
      const fetchImpl = vi.fn(async () => make());
      const { client } = makeClient(fetchImpl);

      await expect(client.getContact('a')).rejects.toBeInstanceOf(
        GraphRequestError
      );
      expect(fetchImpl).toHaveBeenCalledTimes(4); // 1 + maxRetries
    }
  );
});

describe('getDefaultFolderId', () => {
  it('reads the default folder from its first contact', async () => {
    const fetchImpl = vi.fn(async () =>
      json(200, { value: [{ id: 'c1', parentFolderId: 'AAMkDef' }] })
    );
    const { client } = makeClient(fetchImpl);

    expect(await client.getDefaultFolderId()).toBe('AAMkDef');
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe(
      `${GRAPH_BASE_URL}${OUTLOOK_DEFAULT_FOLDER_PROBE_PATH}`
    );
    expect(OUTLOOK_DEFAULT_FOLDER_PROBE_PATH).toBe(
      '/me/contacts?$top=1&$select=parentFolderId'
    );
  });

  it('is null for an empty default folder; a body without value is invalid', async () => {
    const empty = makeClient(vi.fn(async () => json(200, { value: [] })));
    expect(await empty.client.getDefaultFolderId()).toBeNull();

    const broken = makeClient(vi.fn(async () => json(200, {})));
    await expect(broken.client.getDefaultFolderId()).rejects.toMatchObject({
      code: GRAPH_INVALID_RESPONSE_CODE,
    });
  });
});

describe('folderExists', () => {
  it('looks the folder up by id with immutable ids; true on 2xx, false only on 404', async () => {
    const fetchImpl = vi.fn(async (url: string) =>
      url.includes('gone')
        ? json(404, { error: { code: 'ErrorItemNotFound' } })
        : json(200, { id: 'F/1' })
    );
    const { client } = makeClient(fetchImpl);

    expect(await client.folderExists('F/1')).toBe(true);
    expect(await client.folderExists('gone')).toBe(false);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(`${GRAPH_BASE_URL}/me/contactFolders/F%2F1?$select=id`);
    expect(url).toBe(`${GRAPH_BASE_URL}${contactFolderPath('F/1')}`);
    expect(init.headers).toMatchObject({ Prefer: GRAPH_IMMUTABLE_ID_PREFER });
  });

  it.each([
    [
      'a 401',
      () => json(401, { error: { code: 'InvalidAuthenticationToken' } }),
      1,
    ],
    ['a 500 that never clears', () => json(500, {}), 4],
  ])('%s throws instead of answering "gone"', async (_label, make, calls) => {
    const fetchImpl = vi.fn(async () => make());
    const { client } = makeClient(fetchImpl);

    await expect(client.folderExists('F1')).rejects.toBeInstanceOf(
      GraphRequestError
    );
    expect(fetchImpl).toHaveBeenCalledTimes(calls);
  });
});

describe('unreadable responses', () => {
  it('a 2xx body that cannot be read is retried like a transient failure', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('<html>proxy</html>', { status: 200 })
      )
      .mockResolvedValueOnce(
        json(200, {
          value: [{ id: 'a' }],
          '@odata.deltaLink': `${GRAPH_BASE_URL}/d`,
        })
      );
    const { client, sleep } = makeClient(fetchImpl);

    const pages = await collect(client, DELTA_PATH);

    expect(pages).toEqual([
      { value: [{ id: 'a' }], deltaLink: `${GRAPH_BASE_URL}/d` },
    ]);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it('a delta page without a value array is malformed, never an empty page', async () => {
    const fetchImpl = vi.fn(async () =>
      json(200, { '@odata.deltaLink': `${GRAPH_BASE_URL}/d` })
    );
    const { client } = makeClient(fetchImpl);

    await expect(collect(client, DELTA_PATH)).rejects.toMatchObject({
      code: GRAPH_INVALID_RESPONSE_CODE,
    });
  });
});

describe('concurrency and timeouts', () => {
  it('never has more than 4 requests in flight', async () => {
    let inFlight = 0;
    let peak = 0;
    const releases: Array<() => void> = [];
    const fetchImpl = vi.fn(async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise<void>((resolve) => releases.push(resolve));
      inFlight -= 1;
      return json(200, { id: 'x' });
    });
    const { client } = makeClient(fetchImpl);

    const pending = Array.from({ length: 10 }, (_, i) =>
      client.getContact(`c${i}`)
    );
    for (let round = 0; round < 10; round += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      releases.splice(0).forEach((release) => release());
    }
    await Promise.all(pending);

    expect(fetchImpl).toHaveBeenCalledTimes(10);
    expect(peak).toBe(4);
  });

  it('aborts a request after timeoutMs and retries it as transient', async () => {
    const fetchImpl = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('timed out', 'TimeoutError'))
          );
        })
    );
    const { client } = makeClient(fetchImpl, { timeoutMs: 5, maxRetries: 1 });

    const error = await client.getContact('slow').catch((e) => e);

    expect(error).toBeInstanceOf(GraphRequestError);
    expect(error.status).toBe(0);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe('getPhoto (Story 54.3)', () => {
  function binary(
    status: number,
    bytes: Uint8Array,
    headers: Record<string, string> = {}
  ): Response {
    return new Response(bytes, {
      status,
      headers: { 'content-type': 'image/jpeg', ...headers },
    });
  }

  it('GETs /me/contacts/{id}/photo/$value as binary with immutable ids and the bearer token', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const fetchImpl = vi.fn(async () => binary(200, bytes));
    const { client } = makeClient(fetchImpl);

    expect(Array.from((await client.getPhoto('c/1'))!)).toEqual([1, 2, 3]);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(`${GRAPH_BASE_URL}/me/contacts/c%2F1/photo/$value`);
    expect(url).toBe(`${GRAPH_BASE_URL}${contactPhotoPath('c/1')}`);
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer token-1',
      Accept: 'image/*',
      Prefer: GRAPH_IMMUTABLE_ID_PREFER,
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('answers null ONLY on a 404 (no photo); other failures throw', async () => {
    const missing = makeClient(
      vi.fn(async () => json(404, { error: { code: 'ErrorItemNotFound' } }))
    );
    expect(await missing.client.getPhoto('c1')).toBeNull();

    const denied = makeClient(
      vi.fn(async () => json(403, { error: { code: 'ErrorAccessDenied' } }))
    );
    await expect(denied.client.getPhoto('c1')).rejects.toBeInstanceOf(
      GraphRequestError
    );
  });

  it('honours Retry-After on a 429 like every Graph request', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json(429, {}, { 'Retry-After': '3' }))
      .mockResolvedValueOnce(binary(200, new Uint8Array([9])));
    const { client, sleep } = makeClient(fetchImpl);

    expect(Array.from((await client.getPhoto('c1'))!)).toEqual([9]);
    expect(sleep).toHaveBeenCalledWith(3000);
  });

  it('a Retry-After over 5 minutes fails as GraphThrottledError', async () => {
    const { client } = makeClient(
      vi.fn(async () => json(429, {}, { 'Retry-After': '600' }))
    );
    await expect(client.getPhoto('c1')).rejects.toBeInstanceOf(
      GraphThrottledError
    );
  });

  it('rejects a photo over 4 MB — by its Content-Length, before reading the body', async () => {
    const { client } = makeClient(
      vi.fn(async () =>
        binary(200, new Uint8Array([1]), {
          'Content-Length': String(MAX_PHOTO_BYTES + 1),
        })
      )
    );
    await expect(client.getPhoto('c1')).rejects.toMatchObject({
      code: GRAPH_PHOTO_TOO_LARGE_CODE,
    });
  });

  it('rejects a photo body over 4 MB even without a Content-Length', async () => {
    const big = new Uint8Array(MAX_PHOTO_BYTES + 1);
    const { client } = makeClient(vi.fn(async () => binary(200, big)));
    await expect(client.getPhoto('c1')).rejects.toMatchObject({
      code: GRAPH_PHOTO_TOO_LARGE_CODE,
    });
  });

  it('a photo body that cannot be read is retried', async () => {
    const broken = {
      ok: true,
      status: 200,
      headers: new Headers(),
      arrayBuffer: () => Promise.reject(new Error('reset')),
    } as unknown as Response;
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(broken)
      .mockResolvedValueOnce(binary(200, new Uint8Array([7])));
    const { client } = makeClient(fetchImpl);

    expect(Array.from((await client.getPhoto('c1'))!)).toEqual([7]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe('listChildFolders (Story 54.3)', () => {
  it('pages through /me/contactFolders/{id}/childFolders and drops entries without an id', async () => {
    const fetchImpl = vi.fn(async (url: string) =>
      url.includes('childFolders')
        ? json(200, {
            value: [{ id: 'S1', parentFolderId: 'F1' }, { id: '' }, null],
            '@odata.nextLink': `${GRAPH_BASE_URL}/page2`,
          })
        : json(200, { value: [{ id: 'S2', parentFolderId: 'F1' }] })
    );
    const { client } = makeClient(fetchImpl);

    expect(await client.listChildFolders('F1')).toEqual([
      { id: 'S1', parentFolderId: 'F1' },
      { id: 'S2', parentFolderId: 'F1' },
    ]);
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe(
      `${GRAPH_BASE_URL}${childFoldersPath('F1')}`
    );
    expect(childFoldersPath('F/1')).toBe(
      '/me/contactFolders/F%2F1/childFolders?$select=id,parentFolderId'
    );
  });

  it('a 404 surfaces as a GraphRequestError (the folder is gone)', async () => {
    const { client } = makeClient(
      vi.fn(async () => json(404, { error: { code: 'ErrorItemNotFound' } }))
    );
    await expect(client.listChildFolders('F1')).rejects.toMatchObject({
      status: 404,
    });
  });
});
