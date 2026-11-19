// SPDX-License-Identifier: EUPL-1.2
/**
 * `params_hash` (Story 71.2): a per-install HMAC over canonical params, its
 * key in the keychain and never exported; any key failure is "unavailable".
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import * as paramsHash from '../../../../../src/electron/main/agentDispatcher/paramsHash';
import {
  PARAMS_HASH_KEY_ACCOUNT,
  PARAMS_HASH_KEY_SERVICE,
  canonicalJson,
  createParamsHasher,
} from '../../../../../src/electron/main/agentDispatcher/paramsHash';
import { memoryKeychain } from './dispatcherTestKit';

const KEY_ID = `${PARAMS_HASH_KEY_SERVICE}:${PARAMS_HASH_KEY_ACCOUNT}`;

async function readyHasher(key?: string) {
  const memory = memoryKeychain(key ? { [KEY_ID]: key } : {});
  const hasher = createParamsHasher({ keychain: memory.keychain });
  expect(await hasher.ready()).toBe(true);
  return { hasher, ...memory };
}

describe('canonicalJson', () => {
  it('sorts keys at every depth and keeps array order', () => {
    expect(
      canonicalJson({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: null } })
    ).toBe('{"a":{"c":null,"d":[3,{"y":2,"z":1}]},"b":1}');
  });

  it('drops undefined members and reads a bare undefined as null', () => {
    expect(canonicalJson({ a: undefined, b: 1 })).toBe('{"b":1}');
    expect(canonicalJson(undefined)).toBe('null');
  });
});

describe('createParamsHasher', () => {
  it('returns a hex HMAC-SHA-256', async () => {
    const { hasher } = await readyHasher();
    expect(hasher.hash('find-contacts', { query: 'Ann' })).toMatch(
      /^[0-9a-f]{64}$/
    );
  });

  it('one key: a different key order hashes the same', async () => {
    const { hasher } = await readyHasher();
    expect(
      hasher.hash('find-contacts', { query: 'Ann', limit: 5, tag: 'x' })
    ).toBe(hasher.hash('find-contacts', { tag: 'x', limit: 5, query: 'Ann' }));
  });

  it('one key: other args or another tool hash differently', async () => {
    const { hasher } = await readyHasher();
    const base = hasher.hash('find-contacts', { query: 'Ann' });
    expect(hasher.hash('find-contacts', { query: 'Bob' })).not.toBe(base);
    expect(hasher.hash('search-graph', { query: 'Ann' })).not.toBe(base);
    expect(hasher.hash(null, { query: 'Ann' })).not.toBe(base);
  });

  it('an own __proto__ key stays in the hash', async () => {
    const { hasher } = await readyHasher();
    const withProto = JSON.parse('{"__proto__":{"a":1}}');
    expect(hasher.hash('t', withProto)).not.toBe(hasher.hash('t', {}));
    expect(canonicalJson(withProto)).toBe('{"__proto__":{"a":1}}');
  });

  it('too-deep params still hash (a fixed marker), never throw', async () => {
    const { hasher } = await readyHasher();
    let deep: unknown[] = [];
    for (let i = 0; i < 20_000; i += 1) deep = [deep];
    const hash = hasher.hash('t', deep);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hasher.hash(null, { x: deep })).toBe(hash);
  });

  it('two keys: the same args hash differently', async () => {
    const one = await readyHasher('a'.repeat(64));
    const two = await readyHasher('b'.repeat(64));
    const args = { query: 'Ann' };
    expect(one.hasher.hash('find-contacts', args)).not.toBe(
      two.hasher.hash('find-contacts', args)
    );
  });

  it('is not a plain digest of the params (keyed)', async () => {
    const { createHash } = await import('node:crypto');
    const { hasher } = await readyHasher();
    const plain = createHash('sha256')
      .update(canonicalJson({ tool: 'find-contacts', arguments: {} }))
      .digest('hex');
    expect(hasher.hash('find-contacts', {})).not.toBe(plain);
  });

  it('mints a 32-byte key once, stores it, and reuses it', async () => {
    const memory = memoryKeychain();
    const first = createParamsHasher({ keychain: memory.keychain });
    expect(await first.ready()).toBe(true);
    expect(memory.store.get(KEY_ID)).toMatch(/^[0-9a-f]{64}$/);
    expect(await first.ready()).toBe(true);
    expect(memory.keychain.getPassword).toHaveBeenCalledTimes(1);

    const second = createParamsHasher({ keychain: memory.keychain });
    expect(await second.ready()).toBe(true);
    expect(memory.keychain.setPassword).toHaveBeenCalledTimes(1);
    expect(second.hash('t', { a: 1 })).toBe(first.hash('t', { a: 1 }));
  });

  it('concurrent first calls mint one key', async () => {
    const memory = memoryKeychain();
    const hasher = createParamsHasher({ keychain: memory.keychain });
    expect(await Promise.all([hasher.ready(), hasher.ready()])).toEqual([
      true,
      true,
    ]);
    expect(memory.keychain.setPassword).toHaveBeenCalledTimes(1);
  });

  it('a refused save is "unavailable", and is retried later', async () => {
    const memory = memoryKeychain();
    memory.state.failSave = true;
    const hasher = createParamsHasher({ keychain: memory.keychain });
    expect(await hasher.ready()).toBe(false);
    expect(hasher.hash('t', {})).toBeNull();
    memory.state.failSave = false;
    expect(await hasher.ready()).toBe(true);
  });

  it('a failed load (read as empty, save refused) is "unavailable"', async () => {
    const memory = memoryKeychain({ [KEY_ID]: 'd'.repeat(64) });
    memory.state.failLoad = true;
    const hasher = createParamsHasher({ keychain: memory.keychain });
    expect(await hasher.ready()).toBe(false);
    // The keychain refused to write a fresh key over the unreadable store.
    expect(memory.keychain.setPassword).toHaveBeenCalledTimes(1);
    expect(memory.store.get(KEY_ID)).toBe('d'.repeat(64));
  });

  it('a throwing read is "unavailable"', async () => {
    const memory = memoryKeychain();
    memory.keychain.getPassword.mockRejectedValueOnce(new Error('x'));
    const hasher = createParamsHasher({ keychain: memory.keychain });
    expect(await hasher.ready()).toBe(false);
    expect(memory.keychain.setPassword).not.toHaveBeenCalled();
  });

  it('a malformed stored key is "unavailable" and is never overwritten', async () => {
    const memory = memoryKeychain({ [KEY_ID]: 'not-a-key' });
    const hasher = createParamsHasher({ keychain: memory.keychain });
    expect(await hasher.ready()).toBe(false);
    expect(memory.keychain.setPassword).not.toHaveBeenCalled();
  });

  it('exports no key material', async () => {
    const key = 'c'.repeat(64);
    const { hasher } = await readyHasher(key);
    expect(Object.keys(hasher).sort()).toEqual(['hash', 'ready']);
    expect(JSON.stringify(hasher)).not.toContain(key);
    expect(Object.keys(paramsHash).sort()).toEqual([
      'PARAMS_HASH_KEY_ACCOUNT',
      'PARAMS_HASH_KEY_SERVICE',
      'canonicalJson',
      'createParamsHasher',
    ]);
  });
});
