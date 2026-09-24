// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import {
  reassignDuplicateSourceRecords,
  restoreDuplicateSourceRecords,
} from '../../../../../../src/services/kg/workflows/merge/reassignSourceRecords';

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
    expect(prepare).toHaveBeenCalledWith(
      expect.stringContaining('reassigned_from')
    );
    expect(run).toHaveBeenCalledWith(
      'primary',
      'dup',
      expect.any(Number),
      'dup'
    );
  });
});

describe('restoreDuplicateSourceRecords', () => {
  it('is a no-op when db.prepare is missing', () => {
    expect(() =>
      restoreDuplicateSourceRecords(undefined, 'primary', 'dup')
    ).not.toThrow();
    expect(() =>
      restoreDuplicateSourceRecords({} as any, 'primary', 'dup')
    ).not.toThrow();
  });

  it('restores rows stamped reassigned_from onto the duplicate', () => {
    const run = vi.fn().mockReturnValue({ changes: 1 });
    const prepare = vi.fn().mockReturnValue({ run });

    restoreDuplicateSourceRecords({ prepare } as any, 'primary', 'dup');

    expect(prepare).toHaveBeenCalledWith(
      expect.stringContaining(
        "json_extract(provenance, '$.reassigned_from[#-1]')"
      )
    );
    expect(run).toHaveBeenCalledWith(
      'dup',
      expect.any(Number),
      'primary',
      'dup'
    );
  });
});
