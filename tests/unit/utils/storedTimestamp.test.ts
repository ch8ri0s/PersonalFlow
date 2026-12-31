// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, afterEach } from 'vitest';
import { storedTimestampToMs } from '../../../src/utils/storedTimestamp';

describe('storedTimestampToMs (DW-1314)', () => {
  const savedTz = process.env.TZ;
  afterEach(() => {
    if (savedTz === undefined) delete process.env.TZ;
    else process.env.TZ = savedTz;
  });

  it.each(['America/Los_Angeles', 'UTC', 'Asia/Tokyo'])(
    'reads a zone-less SQLite timestamp as UTC in %s',
    (tz) => {
      process.env.TZ = tz;
      expect(storedTimestampToMs('2026-12-30 07:54:41')).toBe(
        Date.UTC(2026, 11, 30, 7, 54, 41)
      );
      expect(storedTimestampToMs('2026-12-30 07:54:41.250')).toBe(
        Date.UTC(2026, 11, 30, 7, 54, 41, 250)
      );
    }
  );

  it('keeps an explicit zone and accepts Date values', () => {
    process.env.TZ = 'America/Los_Angeles';
    expect(storedTimestampToMs('2026-12-30T07:54:41.000Z')).toBe(
      Date.UTC(2026, 11, 30, 7, 54, 41)
    );
    expect(storedTimestampToMs('2026-12-30T08:54:41+01:00')).toBe(
      Date.UTC(2026, 11, 30, 7, 54, 41)
    );
    expect(storedTimestampToMs(new Date(Date.UTC(2026, 0, 1)))).toBe(
      Date.UTC(2026, 0, 1)
    );
  });

  it.each([null, undefined, '', 'not a date'])(
    'returns null for %p',
    (value) => {
      expect(storedTimestampToMs(value)).toBeNull();
    }
  );
});
