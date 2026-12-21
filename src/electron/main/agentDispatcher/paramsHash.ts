// SPDX-License-Identifier: EUPL-1.2
/**
 * `params_hash` of an agent call record (Story 71.2, AD-25): an HMAC-SHA-256
 * over the canonical `{ tool, arguments }`, keyed per install. The key lives
 * in the AD-12 credential store (Electron `safeStorage` via the keychain
 * util), is cached in memory, and is never exported, so an exported audit
 * log cannot be dictionary-matched against guessed arguments.
 *
 * A key that cannot be loaded or saved means "key unavailable": the
 * dispatcher then refuses the call before the tool runs (fail closed).
 */
import { createHmac, randomBytes } from 'node:crypto';
import { logger } from '../../../utils/logger';

/** The slice of the keychain util the hasher uses. */
export interface ParamsHashKeychain {
  getPassword(service: string, account: string): Promise<string | null>;
  setPassword(
    service: string,
    account: string,
    password: string
  ): Promise<void>;
}

export const PARAMS_HASH_KEY_SERVICE = 'personalflow-agent-audit';
export const PARAMS_HASH_KEY_ACCOUNT = 'params-hash-key';

const KEY_BYTES = 32;
const KEY_PATTERN = /^[0-9a-f]{64}$/;
/** HMAC input for params that cannot be canonicalized. */
const UNHASHABLE_MARKER = 'unhashable';

export interface ParamsHasher {
  /** Loads (or creates) the key; false when it is unavailable. */
  ready(): Promise<boolean>;
  /** Hex HMAC of `{ tool, arguments }`, or null before the key is loaded. */
  hash(tool: string | null, args: unknown): string | null;
}

/**
 * Deterministic JSON: object keys sorted at every depth, `undefined` members
 * dropped as `JSON.stringify` does, `undefined` at the top read as `null`.
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value)) ?? 'null';
}

/**
 * Code-unit order, the order a bare `sort()` uses. Not `localeCompare`: its
 * result depends on the runtime's locale data, and the hash must not.
 */
function compareCodeUnits(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (typeof value !== 'object' || value === null) return value;
  // Null prototype: an own `__proto__` key (JSON.parse makes one) stays a
  // key instead of setting the prototype and dropping out of the hash.
  const sorted = Object.create(null) as Record<string, unknown>;
  for (const key of Object.keys(value).sort(compareCodeUnits)) {
    sorted[key] = sortKeys((value as Record<string, unknown>)[key]);
  }
  return sorted;
}

async function loadOrCreateKey(
  keychain: ParamsHashKeychain
): Promise<Buffer | null> {
  try {
    const stored = await keychain.getPassword(
      PARAMS_HASH_KEY_SERVICE,
      PARAMS_HASH_KEY_ACCOUNT
    );
    if (stored !== null) {
      if (KEY_PATTERN.test(stored)) return Buffer.from(stored, 'hex');
      logger.error('Agent audit: stored params-hash key is malformed');
      return null;
    }
    // Not found, or the store failed to load (the keychain reads that as
    // empty): `setPassword` refuses to save after a failed load, so a broken
    // store never gets a fresh key written over it.
    const created = randomBytes(KEY_BYTES).toString('hex');
    await keychain.setPassword(
      PARAMS_HASH_KEY_SERVICE,
      PARAMS_HASH_KEY_ACCOUNT,
      created
    );
    return Buffer.from(created, 'hex');
  } catch (error) {
    logger.error('Agent audit: params-hash key unavailable', {
      error: error instanceof Error ? error.name : typeof error,
    });
    return null;
  }
}

export function createParamsHasher(options: {
  keychain: ParamsHashKeychain;
}): ParamsHasher {
  let key: Buffer | null = null;
  // One load at a time, so concurrent first calls never mint two keys. A
  // failed load is not cached: the next call retries.
  let loading: Promise<Buffer | null> | null = null;

  return {
    async ready() {
      if (key) return true;
      loading ??= loadOrCreateKey(options.keychain).finally(() => {
        loading = null;
      });
      key = (await loading) ?? key;
      return key !== null;
    },
    hash(tool, args) {
      if (!key) return null;
      let canonical: string;
      try {
        canonical = canonicalJson({ tool, arguments: args });
      } catch {
        // Too deep to canonicalize (stack overflow): still hash, so the row
        // is written; every such call shares this marker.
        canonical = UNHASHABLE_MARKER;
      }
      return createHmac('sha256', key).update(canonical).digest('hex');
    },
  };
}
