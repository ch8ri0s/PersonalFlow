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
          getByEntity: vi.fn().mockReturnValue([]),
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
          getByEntity: vi.fn(),
        },
      },
      'contact-1',
      { first_name: 'Jane' },
      'test'
    );
    expect(result).toBeNull();
  });
});
