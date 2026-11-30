// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-335 — the startup redaction sweep pages by id cursor, redacts each id,
 * skips (and counts) a failing one without retrying it forever, stops early
 * with a warning when a page read throws, and never throws itself.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { runContactSuggestionRedactionSweep } from '../../../../../../src/services/kg/workflows/suggestionApproval/contactSuggestionRedactionSweep';

/** A source whose un-redacted set shrinks as ids are redacted. */
function source(ids: string[], failing: string[] = []) {
  const pending = new Set(ids);
  return {
    findUnredactedDeletedContactIds: vi.fn(
      ({ after, limit }: { after: string; limit: number }) =>
        [...pending]
          .sort()
          .filter((id) => id > after)
          .slice(0, limit)
    ),
    redactContact: vi.fn((id: string) => {
      if (failing.includes(id)) throw new Error('locked');
      pending.delete(id);
    }),
  };
}

describe('runContactSuggestionRedactionSweep (DW-335)', () => {
  it('redacts every page, one id at a time', async () => {
    const src = source(['c1', 'c2', 'c3', 'c4', 'c5']);

    const result = await runContactSuggestionRedactionSweep(src, {
      page_size: 2,
    });

    expect(result).toEqual({ redacted: 5, failed: 0 });
    expect(src.redactContact.mock.calls.map((c) => c[0])).toEqual([
      'c1',
      'c2',
      'c3',
      'c4',
      'c5',
    ]);
  });

  it('passes over a failing id instead of retrying it forever', async () => {
    const src = source(['c1', 'c2', 'c3'], ['c2']);

    const result = await runContactSuggestionRedactionSweep(src, {
      page_size: 1,
    });

    expect(result).toEqual({ redacted: 2, failed: 1 });
    expect(src.redactContact).toHaveBeenCalledTimes(3);
  });

  it('finds nothing on a second run', async () => {
    const src = source(['c1']);
    await runContactSuggestionRedactionSweep(src);
    expect(await runContactSuggestionRedactionSweep(src)).toEqual({
      redacted: 0,
      failed: 0,
    });
  });

  it('stops with what it did when a page read throws', async () => {
    const src = source(['c1', 'c2']);
    src.findUnredactedDeletedContactIds
      .mockImplementationOnce(() => ['c1'])
      .mockImplementationOnce(() => {
        throw new Error('no such table: merge_history');
      });

    await expect(
      runContactSuggestionRedactionSweep(src, { page_size: 1 })
    ).resolves.toEqual({ redacted: 1, failed: 0 });
  });
});
