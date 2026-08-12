// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
import { describe, it, expect, vi } from 'vitest';
import {
  DmaAuthRevokedError,
  DmaForbiddenError,
  DmaSchemaMismatchError,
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

    it('throws DmaForbiddenError — NOT DmaAuthRevokedError — on a 403 that is not the "no data found" terminal', async () => {
      const fetchImpl = vi.fn().mockResolvedValueOnce(authFailureResponse(403));
      const client = new LinkedInDmaSnapshotClient({ fetchImpl });

      let caught: unknown;
      try {
        for await (const _c of client.pullConnections('token')) {
          // drain
        }
      } catch (error) {
        caught = error;
      }
      // A 403 means "authenticated, but not permitted" (e.g. a non-EEA member
      // who self-attested wrongly) — calling that a revoked consent invents a
      // cause the response never gave.
      expect(caught).toBeInstanceOf(DmaForbiddenError);
      expect(caught).not.toBeInstanceOf(DmaAuthRevokedError);
      expect((caught as DmaForbiddenError).status).toBe(403);
      expect((caught as DmaForbiddenError).name).toBe('DmaForbiddenError');
    });

    it('treats a 403 whose body says "no data found" as the terminal condition, NOT a refusal', async () => {
      const fetchImpl = vi.fn().mockResolvedValueOnce({
        status: 403,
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
      // The "no data found" check must stay AHEAD of the status split.
      expect(results).toHaveLength(0);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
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

  describe('first-page schema guard', () => {
    const smallConfig = {
      pageSize: 2,
      perRunCap: 2000,
      maxBackoffAttempts: 5,
      baseBackoffMs: 1,
      maxBackoffMs: 10,
    };

    /** A page whose records use keys the code does NOT recognize — what a
     * live CONNECTIONS response looks like if the inferred Title-Case keys in
     * `DMA_CONNECTIONS_FIELD_KEYS` are wrong. */
    function unrecognizedPage(): RawDmaConnection[] {
      return [
        {
          firstName: 'Jane',
          lastName: 'Doe',
          companyName: 'Acme',
          connectedAt: '2024-01-01',
        },
        { firstName: 'John', lastName: 'Roe', companyName: 'Globex' },
      ];
    }

    async function drain(
      client: LinkedInDmaSnapshotClient
    ): Promise<{ results: RawDmaConnection[]; caught: unknown }> {
      const results: RawDmaConnection[] = [];
      let caught: unknown;
      try {
        for await (const connection of client.pullConnections('token')) {
          results.push(connection);
        }
      } catch (error) {
        caught = error;
      }
      return { results, caught };
    }

    it('throws DmaSchemaMismatchError before yielding anything when no first-page record carries a recognized key', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(snapshotBody(unrecognizedPage())));
      const client = new LinkedInDmaSnapshotClient({
        fetchImpl,
        pullConfig: smallConfig,
      });

      const { results, caught } = await drain(client);

      expect(caught).toBeInstanceOf(DmaSchemaMismatchError);
      // Nothing escaped to the caller — no record can reach the ingest layer
      // to be persisted under the collapsed constant remote_id.
      expect(results).toHaveLength(0);
      // The bad page cost exactly one request; no further pagination.
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it('carries the ACTUAL observed keys of data[0] on the error and in the message', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(snapshotBody(unrecognizedPage())));
      const client = new LinkedInDmaSnapshotClient({
        fetchImpl,
        pullConfig: smallConfig,
      });

      const { caught } = await drain(client);
      const error = caught as DmaSchemaMismatchError;

      expect(error.observedKeys).toEqual([
        'firstName',
        'lastName',
        'companyName',
        'connectedAt',
      ]);
      // The message is the reconciliation artifact: it must name BOTH sides.
      expect(error.message).toContain("'First Name'");
      expect(error.message).toContain("'Connected On'");
      expect(error.message).toContain("'firstName'");
      expect(error.message).toContain("'connectedAt'");
      expect(error.message).toContain('DMA_CONNECTIONS_FIELD_KEYS');
      expect(error.name).toBe('DmaSchemaMismatchError');
    });

    it('caps the observed keys it reports at 20', async () => {
      const wideRecord: RawDmaConnection = {};
      for (let i = 0; i < 40; i++) wideRecord[`unknown_${i}`] = `v${i}`;

      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(snapshotBody([wideRecord])));
      const client = new LinkedInDmaSnapshotClient({
        fetchImpl,
        pullConfig: smallConfig,
      });

      const { caught } = await drain(client);
      const error = caught as DmaSchemaMismatchError;

      expect(error.observedKeys).toHaveLength(20);
      expect(error.observedKeys[0]).toBe('unknown_0');
      expect(error.observedKeys[19]).toBe('unknown_19');
      expect(error.message).toContain('(+20 more)');
    });

    it('accepts a first page where only SOME records carry a recognized key (sparse records are legal)', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(
            snapshotBody([
              { 'Connected On': '01 Jan 2024' }, // the only recognized key
              { somethingElse: 'x' },
            ])
          )
        )
        .mockResolvedValueOnce(jsonResponse(snapshotBody([])));
      const client = new LinkedInDmaSnapshotClient({
        fetchImpl,
        pullConfig: smallConfig,
      });

      const { results, caught } = await drain(client);

      expect(caught).toBeUndefined();
      expect(results).toHaveLength(2);
    });

    it('leaves a correctly-keyed pull completely unaffected', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(snapshotBody(connectionsPage(2, 0)))
        )
        .mockResolvedValueOnce(
          jsonResponse(snapshotBody(connectionsPage(2, 2)))
        )
        .mockResolvedValueOnce(noDataFoundResponse());
      const client = new LinkedInDmaSnapshotClient({
        fetchImpl,
        pullConfig: smallConfig,
      });

      const { results, caught } = await drain(client);

      expect(caught).toBeUndefined();
      expect(results).toHaveLength(4);
      expect(results[0]['First Name']).toBe('First0');
      expect(fetchImpl).toHaveBeenCalledTimes(3);
    });

    it('checks the FIRST page only — a later page with unrecognized keys is not re-checked', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(snapshotBody(connectionsPage(2, 0)))
        )
        .mockResolvedValueOnce(jsonResponse(snapshotBody(unrecognizedPage())))
        .mockResolvedValueOnce(noDataFoundResponse());
      const client = new LinkedInDmaSnapshotClient({
        fetchImpl,
        pullConfig: smallConfig,
      });

      const { results, caught } = await drain(client);

      expect(caught).toBeUndefined();
      expect(results).toHaveLength(4);
      expect(fetchImpl.mock.calls[1][0]).toContain('start=2');
    });

    it('does not fire on an empty first page — that is the terminal signal, not a mismatch', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(snapshotBody([])));
      const client = new LinkedInDmaSnapshotClient({
        fetchImpl,
        pullConfig: smallConfig,
      });

      const { results, caught } = await drain(client);

      expect(caught).toBeUndefined();
      expect(results).toHaveLength(0);
    });
  });

  describe('truncation reporting', () => {
    it('fires onTruncated exactly once when the run stops at perRunCap mid-page', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(snapshotBody(connectionsPage(2, 0)))
        )
        .mockResolvedValueOnce(
          jsonResponse(snapshotBody(connectionsPage(2, 2)))
        );
      const onTruncated = vi.fn();
      const client = new LinkedInDmaSnapshotClient({
        fetchImpl,
        pullConfig: {
          pageSize: 2,
          perRunCap: 3, // cap lands mid-way through page 2
          maxBackoffAttempts: 5,
          baseBackoffMs: 1,
          maxBackoffMs: 10,
        },
      });

      const results: RawDmaConnection[] = [];
      for await (const connection of client.pullConnections('token', {
        onTruncated,
      })) {
        results.push(connection);
      }

      expect(results).toHaveLength(3);
      expect(results.map((r) => r['First Name'])).toEqual([
        'First0',
        'First1',
        'First2',
      ]);
      expect(onTruncated).toHaveBeenCalledTimes(1);
      // Stopping at the cap must not cost an extra request.
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it('fires onTruncated when the cap is reached exactly on a page boundary', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(snapshotBody(connectionsPage(2, 0)))
        );
      const onTruncated = vi.fn();
      const client = new LinkedInDmaSnapshotClient({
        fetchImpl,
        pullConfig: {
          pageSize: 2,
          perRunCap: 2,
          maxBackoffAttempts: 5,
          baseBackoffMs: 1,
          maxBackoffMs: 10,
        },
      });

      const results: RawDmaConnection[] = [];
      for await (const connection of client.pullConnections('token', {
        onTruncated,
      })) {
        results.push(connection);
      }

      expect(results).toHaveLength(2);
      // Conservative by design: a member holding exactly perRunCap
      // connections also reports truncated, because proving otherwise costs
      // a quota'd request.
      expect(onTruncated).toHaveBeenCalledTimes(1);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it('never fires onTruncated for a run that ends on a terminal signal', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(snapshotBody(connectionsPage(2, 0)))
        )
        .mockResolvedValueOnce(noDataFoundResponse());
      const onTruncated = vi.fn();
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
      for await (const connection of client.pullConnections('token', {
        onTruncated,
      })) {
        results.push(connection);
      }

      expect(results).toHaveLength(2);
      expect(onTruncated).not.toHaveBeenCalled();
    });

    it('never fires onTruncated when the run ends on an empty page', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(snapshotBody(connectionsPage(1, 0)))
        )
        .mockResolvedValueOnce(jsonResponse(snapshotBody([])));
      const onTruncated = vi.fn();
      const client = new LinkedInDmaSnapshotClient({
        fetchImpl,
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
        onTruncated,
      })) {
        results.push(connection);
      }

      expect(results).toHaveLength(1);
      expect(onTruncated).not.toHaveBeenCalled();
    });
  });
});
