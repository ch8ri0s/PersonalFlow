// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import { reassignDuplicateSourceRecords } from '../../../../../../src/services/kg/workflows/merge/reassignSourceRecords';

describe('reassignDuplicateSourceRecords', () => {
  it('is a no-op when db.prepare is missing', () => {
    expect(() =>
      reassignDuplicateSourceRecords(undefined, 'dup', 'primary')
    ).not.toThrow();
    expect(() =>
      reassignDuplicateSourceRecords({} as any, 'dup', 'primary')
    ).not.toThrow();
  });

  it('reassigns via the source-record repository when prepare exists', () => {
    const run = vi.fn().mockReturnValue({ changes: 1 });
    const prepare = vi.fn().mockReturnValue({ run });

    reassignDuplicateSourceRecords({ prepare } as any, 'dup', 'primary');

    expect(prepare).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE contact_source_records')
    );
    expect(run).toHaveBeenCalledWith('primary', expect.any(Number), 'dup');
  });
});
