// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.1 — AC6/AC9. contentHash is deterministic and stable: same logical
 * content hashes identically regardless of key order, array order, cosmetic
 * whitespace, email casing, or phone formatting; timestamps and version/etag
 * stamps never influence it. isChanged is the version-AND-content gate (AC5).
 */
import { describe, it, expect } from 'vitest';
import {
  contentHash,
  isChanged,
} from '../../../../../src/services/kg/sync/contentHash';
import type { RawRecord } from '../../../../../src/services/kg/sync/SyncConnector.types';

describe('contentHash (AC6)', () => {
  it('is independent of object key order', () => {
    const a: RawRecord = { ident: 'p', first: 'a', last: 'b', org: 'c' };
    const b: RawRecord = { ident: 'p', org: 'c', last: 'b', first: 'a' };
    expect(contentHash(a)).toBe(contentHash(b));
  });

  it('is independent of array order', () => {
    const a: RawRecord = { ident: 'p', emails: ['b@x.com', 'a@x.com'] };
    const b: RawRecord = { ident: 'p', emails: ['a@x.com', 'b@x.com'] };
    expect(contentHash(a)).toBe(contentHash(b));
  });

  it('ignores cosmetic whitespace and email casing', () => {
    const a: RawRecord = { ident: 'p', email: '  Alice@Example.COM ' };
    const b: RawRecord = { ident: 'p', email: 'alice@example.com' };
    expect(contentHash(a)).toBe(contentHash(b));
  });

  it('normalizes phone numbers to digits only', () => {
    const a: RawRecord = { ident: 'p', phone: '+1 (555) 123-4567' };
    const b: RawRecord = { ident: 'p', phone: '15551234567' };
    expect(contentHash(a)).toBe(contentHash(b));
  });

  it('does NOT let timestamps or version/etag stamps influence the hash', () => {
    const clean: RawRecord = { ident: 'p', name: 'alice' };
    const noisy: RawRecord = {
      ident: 'p',
      name: 'alice',
      updated_at: '2026-07-12T00:00:00Z',
      version: 'v99',
      etag: 'W/"abc"',
      remote_version: 'rv7',
    };
    expect(contentHash(noisy)).toBe(contentHash(clean));
  });

  it('changes when real content changes', () => {
    const a: RawRecord = { ident: 'p', name: 'alice' };
    const b: RawRecord = { ident: 'p', name: 'bob' };
    expect(contentHash(a)).not.toBe(contentHash(b));
  });

  it('hashes content only — the ident (identity) does not contribute', () => {
    const a: RawRecord = { ident: 'p1', name: 'alice' };
    const b: RawRecord = { ident: 'p2', name: 'alice' };
    expect(contentHash(a)).toBe(contentHash(b));
  });
});

describe('isChanged (AC5)', () => {
  it('is true only when BOTH version and content hash differ', () => {
    const base = { version: 'v1', contentHash: 'h1' };
    expect(isChanged(base, { version: 'v2', contentHash: 'h2' })).toBe(true);
  });

  it('is false for a cosmetic version bump with identical content', () => {
    const base = { version: 'v1', contentHash: 'h1' };
    expect(isChanged(base, { version: 'v2', contentHash: 'h1' })).toBe(false);
  });

  it('is false when nothing differs', () => {
    const base = { version: 'v1', contentHash: 'h1' };
    expect(isChanged(base, { version: 'v1', contentHash: 'h1' })).toBe(false);
  });

  it('is true for a brand-new item (no base)', () => {
    expect(isChanged(null, { version: 'v1', contentHash: 'h1' })).toBe(true);
  });
});
