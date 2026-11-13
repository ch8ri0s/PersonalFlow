// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * OutlookPhotoFetcher — Story 54.3: the best-effort photo pass. Serial
 * (one request at a time), capped per run, 404 → "no photo" recorded,
 * throttling ends the pass, any other per-photo error is left pending, and
 * one `kg:change` request after a pass that stored something.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { logger } = vi.hoisted(() => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('../../../../src/utils/logger', () => ({ logger }));

import {
  OUTLOOK_PHOTOS_PER_RUN,
  OutlookPhotoFetcher,
} from '../../../../src/plugins/outlook/services/graph/OutlookPhotoFetcher';
import {
  GraphRequestError,
  GraphThrottledError,
  type OutlookPhotoReader,
} from '../../../../src/plugins/outlook/services/graph/OutlookGraphClient';
import type { PluginPhotoPending } from '../../../../src/plugins/core/types';

const SOURCE = 'outlook:u-1';

function pending(count: number): PluginPhotoPending[] {
  return Array.from({ length: count }, (_, i) => ({
    ident: `c${i}`,
    change_key: `ck-${i}`,
  }));
}

function makeHost(list: PluginPhotoPending[]) {
  return {
    listPhotoPending: vi.fn((_source: string, limit: number) =>
      list.slice(0, limit)
    ),
    setPhoto: vi.fn(
      (_s: string, _i: string, _k: string, bytes: Uint8Array | null) =>
        bytes !== null
    ),
    notifyPhotosStored: vi.fn(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('OutlookPhotoFetcher', () => {
  it('fetches serially — never two photos in flight — and stores each with its change key', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const reader: OutlookPhotoReader = {
      getPhoto: vi.fn(async () => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await Promise.resolve();
        inFlight -= 1;
        return new Uint8Array([1]);
      }),
    };
    const host = makeHost(pending(3));

    const result = await new OutlookPhotoFetcher({
      source: SOURCE,
      reader,
      contactSync: host,
    }).run();

    expect(maxInFlight).toBe(1);
    expect(vi.mocked(reader.getPhoto).mock.calls.map(([id]) => id)).toEqual([
      'c0',
      'c1',
      'c2',
    ]);
    expect(host.setPhoto).toHaveBeenNthCalledWith(
      2,
      SOURCE,
      'c1',
      'ck-1',
      new Uint8Array([1])
    );
    expect(result).toEqual({
      fetched: 3,
      stored: 3,
      failed: 0,
      throttled: false,
    });
    expect(host.notifyPhotosStored).toHaveBeenCalledTimes(1);
    expect(host.notifyPhotosStored).toHaveBeenCalledWith(SOURCE, 3);
  });

  it('a 404 (no photo) still records the change key, and stores nothing to broadcast', async () => {
    const reader: OutlookPhotoReader = { getPhoto: vi.fn(async () => null) };
    const host = makeHost(pending(1));

    const result = await new OutlookPhotoFetcher({
      source: SOURCE,
      reader,
      contactSync: host,
    }).run();

    expect(host.setPhoto).toHaveBeenCalledWith(SOURCE, 'c0', 'ck-0', null);
    expect(result.stored).toBe(0);
    expect(host.notifyPhotosStored).not.toHaveBeenCalled();
  });

  it.each([
    ['GraphThrottledError', new GraphThrottledError(429, null, 600_000)],
    ['a 429 the retries could not clear', new GraphRequestError(429, null)],
    ['a 503 the retries could not clear', new GraphRequestError(503, null)],
  ])(
    'throttling on the 3rd photo (%s) ends the pass; the rest stay pending',
    async (_label, error) => {
      const reader: OutlookPhotoReader = {
        getPhoto: vi
          .fn()
          .mockResolvedValueOnce(new Uint8Array([1]))
          .mockResolvedValueOnce(new Uint8Array([2]))
          .mockRejectedValueOnce(error)
          .mockResolvedValue(new Uint8Array([3])),
      };
      const host = makeHost(pending(6));

      const result = await new OutlookPhotoFetcher({
        source: SOURCE,
        reader,
        contactSync: host,
      }).run();

      expect(reader.getPhoto).toHaveBeenCalledTimes(3);
      expect(host.setPhoto).toHaveBeenCalledTimes(2);
      expect(result).toMatchObject({ throttled: true, stored: 2 });
      expect(logger.warn).toHaveBeenCalledWith(
        'Outlook photo pass throttled; the rest stay pending',
        expect.any(Object)
      );
    }
  );

  it('any other Graph error is logged without content and left pending; the pass goes on', async () => {
    const reader: OutlookPhotoReader = {
      getPhoto: vi
        .fn()
        .mockRejectedValueOnce(new GraphRequestError(500, 'ServerError'))
        .mockResolvedValueOnce(new Uint8Array([2])),
    };
    const host = makeHost(pending(2));

    const result = await new OutlookPhotoFetcher({
      source: SOURCE,
      reader,
      contactSync: host,
    }).run();

    expect(result).toEqual({
      fetched: 2,
      stored: 1,
      failed: 1,
      throttled: false,
    });
    // c0 was never recorded, so it stays pending for the next run.
    expect(host.setPhoto).not.toHaveBeenCalledWith(
      SOURCE,
      'c0',
      expect.anything(),
      expect.anything()
    );
    expect(logger.warn).toHaveBeenCalledWith(
      'Outlook contact photo fetch failed; retried next run',
      { status: 500, code: 'ServerError' }
    );
  });

  it('a non-Graph error (no token, account changed) ends the pass', async () => {
    const reader: OutlookPhotoReader = {
      getPhoto: vi.fn().mockRejectedValue(new Error('No Outlook access token')),
    };
    const host = makeHost(pending(5));

    const result = await new OutlookPhotoFetcher({
      source: SOURCE,
      reader,
      contactSync: host,
    }).run();

    expect(reader.getPhoto).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ failed: 1, throttled: false });
  });

  it('a store failure is counted and the pass goes on', async () => {
    const reader: OutlookPhotoReader = {
      getPhoto: vi.fn(async () => new Uint8Array([1])),
    };
    const host = makeHost(pending(2));
    host.setPhoto.mockImplementationOnce(() => {
      throw new Error('SQLITE_BUSY');
    });

    const result = await new OutlookPhotoFetcher({
      source: SOURCE,
      reader,
      contactSync: host,
    }).run();

    expect(result).toMatchObject({ stored: 1, failed: 1 });
  });

  it('a backlog of 500 drains 50 per run', async () => {
    const reader: OutlookPhotoReader = {
      getPhoto: vi.fn(async () => new Uint8Array([1])),
    };
    const host = makeHost(pending(500));

    await new OutlookPhotoFetcher({
      source: SOURCE,
      reader,
      contactSync: host,
    }).run();

    expect(OUTLOOK_PHOTOS_PER_RUN).toBe(50);
    expect(host.listPhotoPending).toHaveBeenCalledWith(SOURCE, 50);
    expect(reader.getPhoto).toHaveBeenCalledTimes(50);
  });
});
