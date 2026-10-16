// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-202 — useDataSourceStatus carries the consent refusal code.
 *
 * `transformStatus` builds the same `DataSourceScanProgress` as
 * useDataSourceScan, so a `scan:status` result's `error_code` must surface as
 * `errorCode` there too.
 */
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

const scanStatus = vi.fn();

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  createDatasourceClient: () => ({ 'scan:status': scanStatus }),
}));

const { useDataSourceStatus } =
  await import('../../../../src/renderer/src/hooks/integrations/useDataSourceStatus');

describe('useDataSourceStatus status transform (DW-202)', () => {
  it('maps error_code to errorCode alongside errorMessage', async () => {
    scanStatus.mockResolvedValue({
      success: true,
      data: {
        status: 'error',
        total_emails: 200,
        scanned_emails: 80,
        discovered_contacts: 4,
        duplicates_skipped: 1,
        started_at: '2026-10-16T08:00:00.000Z',
        error_message: 'Consent for Gmail is missing or has been withdrawn',
        error_code: 'CONSENT_REQUIRED',
      },
    });
    const { result } = renderHook(() => useDataSourceStatus('gmail'));

    await act(async () => {
      await result.current.fetchStatus();
    });

    expect(result.current.status).toMatchObject({
      status: 'error',
      errorMessage: 'Consent for Gmail is missing or has been withdrawn',
      errorCode: 'CONSENT_REQUIRED',
    });
  });
});
