// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for MacContactsBridge.getChanges — pins the JSON-RPC wire contract to
 * the Swift helper (native/mac/ContactsHelper/Sources/main.swift):
 *
 * - request param is `token` (NOT `sinceToken`); omitted for full sync
 * - response fields are `token` (the NEW history token, NOT `nextToken`),
 *   `full_sync`, `changes` [{type, contact_id, contact}], `contacts`
 * - an incremental request the helper rejects (expired/invalid token) falls
 *   back to one clean full resync without a token
 *
 * A rename on either side of the wire must fail these tests. Uses a faked
 * helper transport — never spawns the real (darwin-only) ContactsHelper.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MacContactsBridge } from '../../../../../src/plugins/apple-contacts/native/MacContactsBridge';
import type { MacContactRecord } from '../../../../../src/plugins/apple-contacts/native/MacContactsBridge';

interface WireRequest {
  id: string;
  method: string;
  params?: Record<string, unknown>;
}

/** Reply shape mirroring the helper's Response<T> struct (sans id). */
type WireResponder = (req: WireRequest) => {
  success: boolean;
  data?: unknown;
  error?: string;
};

const AUTHORIZED_STATUS = {
  success: true,
  data: { authorized: true, connected: true, permission: 'authorized' },
};

/**
 * Build a bridge whose helper process is replaced by a fake transport.
 * Requests are captured as the exact JSON the bridge writes to stdin; replies
 * are fed back through the real stdout line parser, so both wire directions
 * exercise production code.
 */
function createBridgeWithFakeHelper(respond: WireResponder) {
  const bridge = new MacContactsBridge();
  const requests: WireRequest[] = [];

  const fakeHelper = {
    stdin: {
      write: (json: string): boolean => {
        const req = JSON.parse(json) as WireRequest;
        requests.push(req);
        const reply = respond(req);
        queueMicrotask(() => {
          (bridge as any).onStdout(
            Buffer.from(JSON.stringify({ id: req.id, ...reply }) + '\n')
          );
        });
        return true;
      },
    },
    kill: () => undefined,
  };

  (bridge as any).helper = fakeHelper;
  (bridge as any).enabled = true;

  return { bridge, requests };
}

function getChangesRequests(requests: WireRequest[]): WireRequest[] {
  return requests.filter((r) => r.method === 'getChanges');
}

const REC_A: MacContactRecord = { id: 'apple-a', first_name: 'Ada' };
const REC_B: MacContactRecord = { id: 'apple-b', first_name: 'Bob' };

describe('MacContactsBridge.getChanges — Swift helper wire contract', () => {
  const originalPlatform = process.platform;

  beforeEach(() => {
    Object.defineProperty(process, 'platform', {
      value: 'darwin',
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(process, 'platform', {
      value: originalPlatform,
      writable: true,
      configurable: true,
    });
  });

  it('sends the change token as params.token (not sinceToken)', async () => {
    const { bridge, requests } = createBridgeWithFakeHelper((req) => {
      if (req.method === 'status') return AUTHORIZED_STATUS;
      return {
        success: true,
        data: {
          token: 'NEXT',
          full_sync: false,
          changes: [],
          contacts: null,
          token_size_bytes: 4,
        },
      };
    });

    await bridge.getChanges('STORED_TOKEN');

    const [req] = getChangesRequests(requests);
    expect(req.params).toEqual({ token: 'STORED_TOKEN' });
    expect(req.params).not.toHaveProperty('sinceToken');
  });

  it('omits the token param entirely when no token is provided (helper full-sync trigger)', async () => {
    const { bridge, requests } = createBridgeWithFakeHelper((req) => {
      if (req.method === 'status') return AUTHORIZED_STATUS;
      return {
        success: true,
        data: {
          token: 'TOK1',
          full_sync: true,
          changes: null,
          contacts: [REC_A],
          token_size_bytes: 4,
        },
      };
    });

    const result = await bridge.getChanges(undefined);

    const [req] = getChangesRequests(requests);
    expect(req.params).toBeUndefined();
    expect(result).toEqual({
      contacts: [REC_A],
      deletes: [],
      nextToken: 'TOK1',
      fullSync: true,
    });
  });

  it('reads the new history token from the response field `token` (not nextToken)', async () => {
    const { bridge } = createBridgeWithFakeHelper((req) => {
      if (req.method === 'status') return AUTHORIZED_STATUS;
      return {
        success: true,
        data: {
          token: 'NEW_HISTORY_TOKEN',
          full_sync: false,
          changes: [],
          contacts: null,
          token_size_bytes: 17,
        },
      };
    });

    const result = await bridge.getChanges('OLD');

    expect(result.nextToken).toBe('NEW_HISTORY_TOKEN');
  });

  it('maps incremental add/update/delete events to contacts and deletes', async () => {
    const { bridge } = createBridgeWithFakeHelper((req) => {
      if (req.method === 'status') return AUTHORIZED_STATUS;
      return {
        success: true,
        data: {
          token: 'NEXT',
          full_sync: false,
          changes: [
            { type: 'add', contact_id: 'apple-a', contact: REC_A },
            { type: 'update', contact_id: 'apple-b', contact: REC_B },
            { type: 'delete', contact_id: 'apple-c', contact: null },
          ],
          contacts: null,
          token_size_bytes: 4,
        },
      };
    });

    const result = await bridge.getChanges('OLD');

    expect(result).toEqual({
      contacts: [REC_A, REC_B],
      deletes: ['apple-c'],
      nextToken: 'NEXT',
      fullSync: false,
    });
  });

  it('falls back to one full resync when the helper rejects the token', async () => {
    const { bridge, requests } = createBridgeWithFakeHelper((req) => {
      if (req.method === 'status') return AUTHORIZED_STATUS;
      if (req.params && 'token' in req.params) {
        // Exact error string from main.swift's unarchive guard.
        return {
          success: false,
          error: 'Could not unarchive token - may be invalid or expired',
        };
      }
      return {
        success: true,
        data: {
          token: 'FRESH',
          full_sync: true,
          changes: null,
          contacts: [REC_A],
          token_size_bytes: 5,
        },
      };
    });

    const result = await bridge.getChanges('EXPIRED');

    const changeReqs = getChangesRequests(requests);
    expect(changeReqs).toHaveLength(2);
    expect(changeReqs[0].params).toEqual({ token: 'EXPIRED' });
    expect(changeReqs[1].params).toBeUndefined();
    expect(result).toEqual({
      contacts: [REC_A],
      deletes: [],
      nextToken: 'FRESH',
      fullSync: true,
    });
  });

  it('returns an empty result (no nextToken) when the fallback resync also fails', async () => {
    const { bridge, requests } = createBridgeWithFakeHelper((req) => {
      if (req.method === 'status') return AUTHORIZED_STATUS;
      return { success: false, error: 'Contacts store unavailable' };
    });

    const result = await bridge.getChanges('EXPIRED');

    expect(getChangesRequests(requests)).toHaveLength(2);
    expect(result).toEqual({ contacts: [], deletes: [], fullSync: false });
    expect(result.nextToken).toBeUndefined();
  });

  it('does not retry when a token-less full sync fails', async () => {
    const { bridge, requests } = createBridgeWithFakeHelper((req) => {
      if (req.method === 'status') return AUTHORIZED_STATUS;
      return { success: false, error: 'Contacts store unavailable' };
    });

    const result = await bridge.getChanges(undefined);

    expect(getChangesRequests(requests)).toHaveLength(1);
    expect(result).toEqual({ contacts: [], deletes: [], fullSync: false });
  });
});
