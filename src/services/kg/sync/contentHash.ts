// SPDX-License-Identifier: EUPL-1.2
/**
 * Deterministic, provider-agnostic content hashing + change detection
 * (Story 53.1, AC5/AC6/AC9).
 *
 * `contentHash` mirrors the normalization already proven in
 * `apple-contacts/services/contact-baseline.ts#computeContactHash` (emails
 * lowercased/trimmed, phones digit-only, arrays sorted, SHA-256 over a
 * key-sorted JSON) but generalized over an opaque `RawRecord` — so the shared
 * engine never imports Apple code. Same logical content => same hash,
 * regardless of key order or cosmetic whitespace. NO timestamps and NO
 * provider version strings enter the hash.
 *
 * @module sync/contentHash
 */

import { createHash } from 'node:crypto';
import type { RawRecord } from './SyncConnector.types';

/**
 * Keys excluded from the content hash: identity, wall-clock timestamps, and
 * provider version/etag/token stamps. Excluding these is what makes a cosmetic
 * provider rewrite (version bump, re-serialized field) hash identically — the
 * ping-pong killer (AC5) — and enforces "no wall clocks / no version strings
 * in the hash" (AC6/AC9). Matched case-insensitively against each key.
 */
// Split from one mega-alternation into small, category-grouped patterns so no
// single regex trips SonarQube's cognitive-complexity limit (S5843). Their
// union matches exactly the same keys as the original single regex; the
// volatile-key exclusion behaviour is covered by contentHash.test.ts.
const VOLATILE_KEY_IDENTITY = /^(?:ident|id)$/i;
const VOLATILE_KEY_TIME_AT =
  /^(?:updated?_?at|created?_?at|modified?(?:_?at)?)$/i;
const VOLATILE_KEY_TIME_SIMPLE =
  /^(?:last_?modified|last_?synced|timestamp|mtime|ctime)$/i;
const VOLATILE_KEY_VERSION =
  /^(?:version|_?rev|etag|remote_?version|local_?version)$/i;
const VOLATILE_KEY_TOKEN_REF = /^(?:remote_?ref|change_?token|sync_?token)$/i;

/** True when `key` is identity/timestamp/version/token noise excluded from the hash. */
function isVolatileKey(key: string): boolean {
  return (
    VOLATILE_KEY_IDENTITY.test(key) ||
    VOLATILE_KEY_TIME_AT.test(key) ||
    VOLATILE_KEY_TIME_SIMPLE.test(key) ||
    VOLATILE_KEY_VERSION.test(key) ||
    VOLATILE_KEY_TOKEN_REF.test(key)
  );
}

/** Keys whose string values are normalized to digits only (phone numbers). */
const PHONE_KEY = /(phone|mobile|^tel$|telephone|fax)/i;

/**
 * Code-unit string comparator (S2871 requires an explicit compare fn).
 * Deliberately NOT locale-aware: this ordering feeds a SHA-256 that must be
 * identical across machines and locales.
 */
function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Recursively normalize a single value under a given key. Strings are trimmed
 * and lowercased (phone-keyed strings are reduced to digits); arrays are
 * element-normalized then sorted by their serialized form; nested objects are
 * key-sorted with volatile keys dropped.
 */
function normalizeValue(key: string, value: unknown): unknown {
  if (Array.isArray(value)) {
    // Normalize each element; coalesce `undefined` -> null so the array matches
    // its own JSON serialization (`JSON.stringify([undefined])` === "[null]")
    // AND the sort comparator below always receives a string key. Without this,
    // `JSON.stringify(undefined)` is `undefined`, `byCodeUnit(undefined, x)`
    // returns 0 for every pair, and the (stable) sort leaves order untouched --
    // so two logically-identical payloads that differ only in where `undefined`
    // sits in an array would hash differently (non-deterministic hash).
    const items = value.map((entry) => {
      const normalized = normalizeValue(key, entry);
      return normalized === undefined ? null : normalized;
    });
    // Sort by a stable serialized form so array order never affects the hash.
    items.sort((a, b) =>
      byCodeUnit(JSON.stringify(a) ?? 'null', JSON.stringify(b) ?? 'null')
    );
    return items;
  }
  if (value !== null && typeof value === 'object') {
    return normalizeObject(value as Record<string, unknown>);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (PHONE_KEY.test(key)) {
      return trimmed.replaceAll(/\D/g, '');
    }
    return trimmed.toLowerCase();
  }
  // number | boolean | null | undefined
  return value;
}

/**
 * Normalize an object: drop volatile keys, sort remaining keys by code unit,
 * recurse. Built via `Object.entries`/`Object.fromEntries` (no computed member
 * access) so key order is deterministic without dynamic bracket indexing.
 */
function normalizeObject(
  obj: Record<string, unknown>
): Record<string, unknown> {
  const entries = Object.entries(obj)
    .filter(([key]) => !isVolatileKey(key))
    .sort(([a], [b]) => byCodeUnit(a, b))
    .map(
      ([key, value]) => [key, normalizeValue(key, value)] as [string, unknown]
    )
    .filter(([, value]) => value !== undefined);
  return Object.fromEntries(entries) as Record<string, unknown>;
}

/**
 * SHA-256 hex digest over the normalized, key-sorted content of `record`.
 * Deterministic and stable: reordering fields, cosmetic whitespace, phone
 * formatting, and email casing do not change the result; timestamps and
 * version/etag/token fields never contribute.
 */
export function contentHash(record: RawRecord): string {
  const normalized = normalizeObject(record);
  const json = JSON.stringify(normalized);
  return createHash('sha256').update(json).digest('hex');
}

/** The minimal per-side stamp pair the change test compares. */
export interface SideStamp {
  version: string | null;
  contentHash: string | null;
}

/**
 * "Changed" for a side (AC5): true ONLY when the version stamp differs from
 * the base AND the normalized-content hash differs. A version bump with an
 * identical content hash (cosmetic provider rewrite) is NOT a change — it
 * causes no write and no conflict. A brand-new item (no base) is a change.
 */
export function isChanged(
  base: SideStamp | null | undefined,
  current: SideStamp
): boolean {
  if (!base) return true;
  const versionDiffers = base.version !== current.version;
  const contentDiffers = base.contentHash !== current.contentHash;
  return versionDiffers && contentDiffers;
}
