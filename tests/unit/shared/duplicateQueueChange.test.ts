// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it } from 'vitest';
import {
  dedupCheckChangeId,
  isDuplicateQueueChangeId,
} from '../../../src/shared/duplicateQueueChange';

describe('duplicate-queue change ids (DW-338)', () => {
  it('builds `<source>-dedup-check`', () => {
    expect(dedupCheckChangeId('apple-contacts')).toBe(
      'apple-contacts-dedup-check'
    );
  });

  it('recognises built ids and rejects entity ids', () => {
    expect(isDuplicateQueueChangeId(dedupCheckChangeId('contact-create'))).toBe(
      true
    );
    expect(isDuplicateQueueChangeId('9b2f0c4e-contact-uuid')).toBe(false);
    expect(isDuplicateQueueChangeId('dedup-check-something')).toBe(false);
    expect(isDuplicateQueueChangeId('-dedup-check')).toBe(false);
    expect(isDuplicateQueueChangeId(undefined)).toBe(false);
    expect(isDuplicateQueueChangeId(null)).toBe(false);
  });

  it('refuses an empty source', () => {
    expect(() => dedupCheckChangeId('')).toThrow();
    expect(() => dedupCheckChangeId('  ')).toThrow();
  });
});
