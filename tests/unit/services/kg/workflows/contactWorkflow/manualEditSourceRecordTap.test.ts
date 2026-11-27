// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import {
  mergeManualEditPayload,
  writeManualEditSourceRecord,
} from '../../../../../../src/services/kg/workflows/contactWorkflow/manualEditSourceRecordTap';

describe('mergeManualEditPayload', () => {
  it('accumulates a later field onto an existing manual payload', () => {
    expect(
      mergeManualEditPayload({ company: 'Acme' }, { first_name: 'Jane' })
    ).toEqual({ company: 'Acme', first_name: 'Jane' });
  });

  it('treats a missing existing payload as an empty base', () => {
    expect(mergeManualEditPayload(undefined, { first_name: 'Jane' })).toEqual({
      first_name: 'Jane',
    });
  });

  it('treats a non-object patch as empty', () => {
    expect(mergeManualEditPayload({ first_name: 'Jane' }, null)).toEqual({
      first_name: 'Jane',
    });
  });
});

describe('writeManualEditSourceRecord', () => {
  it('writes an accumulated manual source record', () => {
    const upsert = vi.fn();
    const getByConnectorRemoteId = vi
      .fn()
      .mockReturnValue({ payload: { company: 'Acme' } });

    const merged = writeManualEditSourceRecord(
      {
        contactSourceRecordRepository: {
          getByConnectorRemoteId,
          upsert,
          getLiveByEntity: vi.fn().mockReturnValue([]),
        },
      },
      'contact-1',
      { first_name: 'Jane' },
      'test'
    );

    expect(merged).toEqual({ company: 'Acme', first_name: 'Jane' });
    expect(upsert).toHaveBeenCalledTimes(1);
    const [record, connector] = upsert.mock.calls[0];
    expect(connector).toBe('manual');
    expect(record).toMatchObject({
      entityId: 'contact-1',
      connector: 'manual',
      remoteId: 'contact-1',
      payload: { company: 'Acme', first_name: 'Jane' },
    });
    expect(record.provenance).toMatchObject({
      source: 'manual',
      method: 'manual-edit',
    });
  });

  it('returns null and does not throw when the repository is unwired', () => {
    expect(
      writeManualEditSourceRecord(
        {},
        'contact-1',
        { first_name: 'Jane' },
        'test'
      )
    ).toBeNull();
  });

  it('returns null when the source-record write throws', () => {
    const result = writeManualEditSourceRecord(
      {
        contactSourceRecordRepository: {
          getByConnectorRemoteId: () => {
            throw new Error('db unavailable');
          },
          upsert: vi.fn(),
          getLiveByEntity: vi.fn(),
        },
      },
      'contact-1',
      { first_name: 'Jane' },
      'test'
    );
    expect(result).toBeNull();
  });
});

describe('writeManualEditSourceRecord — hydration-owned fields', () => {
  const makeRepo = (existingPayload?: unknown) => {
    const upsert = vi.fn();
    const getByConnectorRemoteId = vi
      .fn()
      .mockReturnValue(
        existingPayload === undefined ? null : { payload: existingPayload }
      );
    return {
      upsert,
      getByConnectorRemoteId,
      repos: {
        contactSourceRecordRepository: {
          getByConnectorRemoteId,
          upsert,
          getLiveByEntity: vi.fn().mockReturnValue([]),
        },
      },
    };
  };

  // company/company_id/current_position are recomputed from the works_at
  // relation by ContactHydrationService on every projection, and survivorship
  // is applied *after* hydration. Recording them would let a stale name win
  // the overlay forever once the employer changes via contact:changeCompany.
  it('strips relation-derived keys from the patch but keeps ordinary fields', () => {
    const { upsert, repos } = makeRepo();

    const merged = writeManualEditSourceRecord(
      repos,
      'contact-1',
      {
        first_name: 'Jane',
        job_title: 'Staff Engineer',
        linkedin_url: 'https://example.test/in/jane',
        notes: 'met at conf',
        company: 'Acme',
        company_id: 'company-9',
        current_position: 'Staff Engineer',
        emails: ['jane@example.test'],
        phones: ['+41791234567'],
        meeting_ids: ['meeting-1'],
        tags: ['vip'],
      },
      'test'
    );

    expect(merged).toEqual({
      first_name: 'Jane',
      job_title: 'Staff Engineer',
      linkedin_url: 'https://example.test/in/jane',
      notes: 'met at conf',
    });
    expect(upsert.mock.calls[0][0].payload).toEqual(merged);
  });

  it('writes nothing when the patch holds only relation-derived keys', () => {
    const { upsert, getByConnectorRemoteId, repos } = makeRepo({
      first_name: 'Jane',
    });

    const merged = writeManualEditSourceRecord(
      repos,
      'contact-1',
      { company: 'Acme', tags: ['vip'] },
      'test'
    );

    expect(merged).toBeNull();
    expect(upsert).not.toHaveBeenCalled();
    expect(getByConnectorRemoteId).not.toHaveBeenCalled();
  });

  it('does not retroactively strip keys already stored in the payload', () => {
    const { upsert, repos } = makeRepo({ company: 'Acme' });

    const merged = writeManualEditSourceRecord(
      repos,
      'contact-1',
      { first_name: 'Jane' },
      'test'
    );

    expect(merged).toEqual({ company: 'Acme', first_name: 'Jane' });
    expect(upsert).toHaveBeenCalledTimes(1);
  });
});

describe('writeManualEditSourceRecord — empty and unreadable payloads', () => {
  const makeRepo = (existing: unknown) => {
    const upsert = vi.fn();
    const getByConnectorRemoteId = vi.fn().mockReturnValue(existing);
    return {
      upsert,
      getByConnectorRemoteId,
      repos: {
        contactSourceRecordRepository: {
          getByConnectorRemoteId,
          upsert,
          getLiveByEntity: vi.fn().mockReturnValue([]),
        },
      },
    };
  };

  // An empty patch previously re-upserted the row with a fresh observed_at,
  // re-stamping set_at on every manual-owned provenance row for an edit that
  // changed no contact field at all.
  it.each([
    ['an empty object', {}],
    ['undefined', undefined],
    ['a non-object', 'nope'],
  ])('writes nothing and reads nothing for %s', (_label, patch) => {
    const { upsert, getByConnectorRemoteId, repos } = makeRepo({
      payload: { first_name: 'Jane' },
    });

    expect(
      writeManualEditSourceRecord(repos, 'contact-1', patch, 'test')
    ).toBeNull();
    expect(upsert).not.toHaveBeenCalled();
    expect(getByConnectorRemoteId).not.toHaveBeenCalled();
  });

  // safeJsonParse returns null for a malformed payload column. Merging that
  // onto {} would drop every previously accumulated manual field — the exact
  // opposite of this tap's accumulate-never-replace contract.
  it('aborts instead of overwriting when a prior payload is unreadable', () => {
    const { upsert, repos } = makeRepo({ payload: null });

    expect(
      writeManualEditSourceRecord(
        repos,
        'contact-1',
        { first_name: 'Jane' },
        'test'
      )
    ).toBeNull();
    expect(upsert).not.toHaveBeenCalled();
  });

  it('still writes when there is no prior record at all', () => {
    const { upsert, repos } = makeRepo(null);

    expect(
      writeManualEditSourceRecord(
        repos,
        'contact-1',
        { first_name: 'Jane' },
        'test'
      )
    ).toEqual({ first_name: 'Jane' });
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it('never throws when the repository upsert throws', () => {
    const getByConnectorRemoteId = vi.fn().mockReturnValue(null);
    const upsert = vi.fn(() => {
      throw new Error('database is locked');
    });

    expect(() =>
      writeManualEditSourceRecord(
        {
          contactSourceRecordRepository: {
            getByConnectorRemoteId,
            upsert,
            getLiveByEntity: vi.fn().mockReturnValue([]),
          },
        },
        'contact-1',
        { first_name: 'Jane' },
        'test'
      )
    ).not.toThrow();
  });
});
