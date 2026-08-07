// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
import { describe, it, expect, vi } from 'vitest';
import {
  DmaAuthRevokedError,
  LinkedInDmaSnapshotClient,
  type RawDmaConnection,
} from '../../../../../src/plugins/linkedin/dma/LinkedInDmaSnapshotClient';
import { DMA_SNAPSHOT_PULL_CONFIG } from '../../../../../src/plugins/linkedin/dma/dmaSnapshotConstants';

function jsonResponse(body: unknown, init: { status?: number } = {}) {
  const status = init.status ?? 200;
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: () => null },
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function noDataFoundResponse() {
  return {
    status: 404,
    ok: false,
    headers: { get: () => null },
    json: async () => ({}),
    text: async () => 'No data found for this memberId',
  } as unknown as Response;
}

function rateLimitedResponse(retryAfter: string | null = '0') {
  return {
    status: 429,
    ok: false,
    headers: {
      get: (name: string) => (name === 'Retry-After' ? retryAfter : null),
    },
    json: async () => ({}),
    text: async () => 'Rate limit exceeded',
  } as unknown as Response;
}

function connectionsPage(count: number, offset = 0): RawDmaConnection[] {
  return Array.from({ length: count }, (_, i) => ({
    'First Name': `First${offset + i}`,
    'Last Name': `Last${offset + i}`,
    Company: 'Acme',
    Position: 'Engineer',
    'Connected On': '01 Jan 2024',
  }));
}

function snapshotBody(
  data: RawDmaConnection[],
  paging: { total?: number } = {}
) {
  return {
    elements: [{ snapshotDomain: 'CONNECTIONS', snapshotData: data }],
    paging: { start: 0, count: data.length, ...paging },
  };
}

describe('LinkedInDmaSnapshotClient', () => {
  describe('pagination', () => {
    it('consumes all pages via start+count until the terminal "no data" signal, ignoring a misleading paging.total', async () => {
      const fetchImpl = vi
        .fn()
        // Page 1: 3 connections, but paging.total falsely claims only 1 —
        // the client must NOT stop because of this.
        .mockResolvedValueOnce(
          jsonResponse(snapshotBody(connectionsPage(3, 0), { total: 1 }))
        )
        .mockResolvedValueOnce(
          jsonResponse(snapshotBody(connectionsPage(2, 3), { total: 1 }))
        )
        // Terminal page: explicit "No data found" error.
        .mockResolvedValueOnce(noDataFoundResponse());

      const client = new LinkedInDmaSnapshotClient({
        fetchImpl,
        pullConfig: {
          pageSize: 3,
          perRunCap: 2000,
          maxBackoffAttempts: 5,
          baseBackoffMs: 1,
          maxBackoffMs: 10,
        },
      });

      const results: RawDmaConnection[] = [];
      for await (const connection of client.pullConnections('token')) {
        results.push(connection);
      }

      expect(results).toHaveLength(5);
      expect(fetchImpl).toHaveBeenCalledTimes(3);
      // start increments by pageSize (count) each call — never by paging.total.
      expect(fetchImpl.mock.calls[0][0]).toContain('start=0');
      expect(fetchImpl.mock.calls[1][0]).toContain('start=3');
      expect(fetchImpl.mock.calls[2][0]).toContain('start=6');
    });

    it('stops on an empty/absent snapshotData 2xx page (the other terminal signal)', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(snapshotBody(connectionsPage(2, 0)))
        )
        .mockResolvedValueOnce(jsonResponse(snapshotBody([])));

      const client = new LinkedInDmaSnapshotClient({
        fetchImpl,
        pullConfig: {
          pageSize: 2,
          perRunCap: 2000,
          maxBackoffAttempts: 5,
          baseBackoffMs: 1,
          maxBackoffMs: 10,
        },
      });

      const results: RawDmaConnection[] = [];
      for await (const connection of client.pullConnections('token')) {
        results.push(connection);
      }

      expect(results).toHaveLength(2);
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it('sends the confirmed LinkedIn-Version and X-RestLi-Protocol-Version headers', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(snapshotBody([])));

      const client = new LinkedInDmaSnapshotClient({ fetchImpl });
      const results: RawDmaConnection[] = [];
      for await (const connection of client.pullConnections('token-abc')) {
        results.push(connection);
      }

      const [, requestInit] = fetchImpl.mock.calls[0];
      expect(requestInit.headers).toMatchObject({
        Authorization: 'Bearer token-abc',
        'Linkedin-Version': '202312',
        'X-RestLi-Protocol-Version': '2.0.0',
      });
    });
  });

  describe('per-run cap', () => {
    it('stops yielding once perRunCap is reached, even mid-page', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(snapshotBody(connectionsPage(5, 0)))
        );

      const client = new LinkedInDmaSnapshotClient({
        fetchImpl,
        pullConfig: {
          pageSize: 5,
          perRunCap: 3, // less than the page size — must stop mid-page
          maxBackoffAttempts: 5,
          baseBackoffMs: 1,
          maxBackoffMs: 10,
        },
      });

      const results: RawDmaConnection[] = [];
      for await (const connection of client.pullConnections('token')) {
        results.push(connection);
      }

      expect(results).toHaveLength(3);
      // The cap was hit within the first page — no second page fetched.
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    });
  });

  describe('429 + backoff', () => {
    it('backs off on 429, honors Retry-After, and resumes without a hard failure', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(rateLimitedResponse('0'))
        .mockResolvedValueOnce(
          jsonResponse(snapshotBody(connectionsPage(1, 0)))
        )
        .mockResolvedValueOnce(jsonResponse(snapshotBody([])));

      const onBackoff = vi.fn();
      const sleep = vi.fn().mockResolvedValue(undefined);

      const client = new LinkedInDmaSnapshotClient({
        fetchImpl,
        sleep,
        pullConfig: {
          pageSize: 1,
          perRunCap: 2000,
          maxBackoffAttempts: 5,
          baseBackoffMs: 1,
          maxBackoffMs: 10,
        },
      });

      const results: RawDmaConnection[] = [];
      for await (const connection of client.pullConnections('token', {
        onBackoff,
      })) {
        results.push(connection);
      }

      expect(results).toHaveLength(1);
      expect(onBackoff).toHaveBeenCalledTimes(1);
      expect(onBackoff.mock.calls[0][0]).toMatchObject({
        attempt: 1,
        status: 429,
        retryAfterHeader: '0',
      });
      expect(sleep).toHaveBeenCalledTimes(1);
      // Retried the SAME page (start=0) after backing off.
      expect(fetchImpl).toHaveBeenCalledTimes(3);
      expect(fetchImpl.mock.calls[0][0]).toContain('start=0');
      expect(fetchImpl.mock.calls[1][0]).toContain('start=0');
    });

    it('honors an RFC 7231 HTTP-date Retry-After (sleeps until that date, not the exponential default)', async () => {
      const retryAtMs = 5000;
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(
          rateLimitedResponse(new Date(Date.now() + retryAtMs).toUTCString())
        )
        .mockResolvedValueOnce(jsonResponse(snapshotBody([])));
      const sleep = vi.fn().mockResolvedValue(undefined);

      const client = new LinkedInDmaSnapshotClient({
        fetchImpl,
        sleep,
        pullConfig: {
          pageSize: 1,
          perRunCap: 2000,
          maxBackoffAttempts: 5,
          baseBackoffMs: 1,
          maxBackoffMs: 60000, // large enough that the date is NOT the cap
        },
      });

      for await (const _c of client.pullConnections('token')) {
        // drain
      }

      expect(sleep).toHaveBeenCalledTimes(1);
      const waitMs = sleep.mock.calls[0][0] as number;
      // toUTCString truncates to whole seconds and a little wall-clock time
      // elapses before computeBackoffMs runs — the wait must still be within
      // one second of the header's date, never the 1ms exponential default
      // and never the 60000ms cap.
      expect(waitMs).toBeGreaterThan(retryAtMs - 1500);
      expect(waitMs).toBeLessThanOrEqual(retryAtMs);
    });

    it('caps a huge Retry-After seconds value at maxBackoffMs', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(rateLimitedResponse('999999'))
        .mockResolvedValueOnce(jsonResponse(snapshotBody([])));
      const sleep = vi.fn().mockResolvedValue(undefined);

      const client = new LinkedInDmaSnapshotClient({
        fetchImpl,
        sleep,
        pullConfig: {
          pageSize: 1,
          perRunCap: 2000,
          maxBackoffAttempts: 5,
          baseBackoffMs: 1,
          maxBackoffMs: 10,
        },
      });

      for await (const _c of client.pullConnections('token')) {
        // drain
      }

      expect(sleep).toHaveBeenCalledTimes(1);
      expect(sleep.mock.calls[0][0]).toBe(10);
    });

    it('throws after exhausting maxBackoffAttempts consecutive 429s', async () => {
      const fetchImpl = vi.fn().mockResolvedValue(rateLimitedResponse('0'));
      const sleep = vi.fn().mockResolvedValue(undefined);

      const client = new LinkedInDmaSnapshotClient({
        fetchImpl,
        sleep,
        pullConfig: {
          pageSize: 1,
          perRunCap: 2000,
          maxBackoffAttempts: 2,
          baseBackoffMs: 1,
          maxBackoffMs: 10,
        },
      });

      await expect(async () => {
        for await (const _connection of client.pullConnections('token')) {
          // drain
        }
      }).rejects.toThrow(/exhausted/i);
    });
  });

  describe('revocation classification (Story 59.4, AC6)', () => {
    function authFailureResponse(status: 401 | 403) {
      return {
        status,
        ok: false,
        headers: { get: () => null },
        json: async () => ({}),
        text: async () => 'Invalid access token',
      } as unknown as Response;
    }

    it('throws a typed DmaAuthRevokedError on a 401 that is not the "no data found" terminal', async () => {
      const fetchImpl = vi.fn().mockResolvedValueOnce(authFailureResponse(401));
      const client = new LinkedInDmaSnapshotClient({ fetchImpl });

      let caught: unknown;
      try {
        for await (const _c of client.pullConnections('token')) {
          // drain
        }
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(DmaAuthRevokedError);
      expect((caught as InstanceType<typeof DmaAuthRevokedError>).status).toBe(
        401
      );
    });

    it('throws a typed DmaAuthRevokedError on a 403 that is not the "no data found" terminal', async () => {
      const fetchImpl = vi.fn().mockResolvedValueOnce(authFailureResponse(403));
      const client = new LinkedInDmaSnapshotClient({ fetchImpl });

      await expect(async () => {
        for await (const _c of client.pullConnections('token')) {
          // drain
        }
      }).rejects.toBeInstanceOf(DmaAuthRevokedError);
    });

    it('treats a 401/403 "no data found" body as the terminal condition, NOT a revocation', async () => {
      const fetchImpl = vi.fn().mockResolvedValueOnce({
        status: 401,
        ok: false,
        headers: { get: () => null },
        json: async () => ({}),
        text: async () => 'No data found for this memberId',
      } as unknown as Response);
      const client = new LinkedInDmaSnapshotClient({ fetchImpl });

      const results: RawDmaConnection[] = [];
      for await (const connection of client.pullConnections('token')) {
        results.push(connection);
      }
      expect(results).toHaveLength(0);
    });

    it('keeps a 500 as a generic Error, NOT DmaAuthRevokedError', async () => {
      const fetchImpl = vi.fn().mockResolvedValueOnce({
        status: 500,
        ok: false,
        headers: { get: () => null },
        json: async () => ({}),
        text: async () => 'Internal Server Error',
      } as unknown as Response);
      const client = new LinkedInDmaSnapshotClient({ fetchImpl });

      let caught: unknown;
      try {
        for await (const _c of client.pullConnections('token')) {
          // drain
        }
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(Error);
      expect(caught).not.toBeInstanceOf(DmaAuthRevokedError);
    });

  });

  describe('default pull config', () => {
    it('a client constructed without pullConfig requests DMA_SNAPSHOT_PULL_CONFIG.pageSize per page', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(snapshotBody([])));

      const client = new LinkedInDmaSnapshotClient({ fetchImpl });
      for await (const _c of client.pullConnections('token')) {
        // drain
      }

      expect(fetchImpl).toHaveBeenCalledTimes(1);
      const url = fetchImpl.mock.calls[0][0] as string;
      expect(url).toContain(`count=${DMA_SNAPSHOT_PULL_CONFIG.pageSize}`);
      expect(url).toContain('start=0');
    });
  });
});
