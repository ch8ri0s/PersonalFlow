// SPDX-License-Identifier: EUPL-1.2
/** CSV import progress and its quartile announcements (Story 93.5). */
import { describe, expect, it } from 'vitest';
import { csvImportPercent, quartileToAnnounce } from '../importProgress';

describe('csvImportPercent', () => {
  it('is the stored count growth over the row total, floored', () => {
    expect(
      csvImportPercent({ baseline: 10, storedCount: 110, totalRows: 400 })
    ).toBe(25);
    expect(
      csvImportPercent({ baseline: 0, storedCount: 133, totalRows: 400 })
    ).toBe(33);
  });

  it('never goes below 0 or above 100', () => {
    expect(
      csvImportPercent({ baseline: 50, storedCount: 40, totalRows: 10 })
    ).toBe(0);
    expect(
      csvImportPercent({ baseline: 0, storedCount: 900, totalRows: 10 })
    ).toBe(100);
  });

  it('is unknown without a baseline, a count or rows', () => {
    expect(
      csvImportPercent({ baseline: null, storedCount: 5, totalRows: 10 })
    ).toBeNull();
    expect(
      csvImportPercent({ baseline: 0, storedCount: null, totalRows: 10 })
    ).toBeNull();
    expect(
      csvImportPercent({ baseline: 0, storedCount: 5, totalRows: 0 })
    ).toBeNull();
  });
});

describe('quartileToAnnounce', () => {
  it('announces each threshold once, in order', () => {
    let last = 0;
    const said: number[] = [];
    for (const percent of [0, 10, 25, 26, 49, 50, 74, 75, 90, 100]) {
      const quartile = quartileToAnnounce(last, percent);
      if (quartile !== null) {
        said.push(quartile);
        last = quartile;
      }
    }
    expect(said).toEqual([25, 50, 75]);
  });

  it('a jump over several thresholds announces only the highest', () => {
    expect(quartileToAnnounce(0, 80)).toBe(75);
    expect(quartileToAnnounce(75, 100)).toBeNull();
  });

  it('says nothing while progress is unknown', () => {
    expect(quartileToAnnounce(0, null)).toBeNull();
  });
});
