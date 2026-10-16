// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-202 — useDataSourceScan carries the consent refusal code.
 *
 * The main process puts `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE` on the
 * `scan:progress` payload's `error_code`. `transformProgress` must surface it
 * as `errorCode`, the field GmailScanSummary branches on (via the
 * `GmailScanProgress` alias in useGmailScan).
 */
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

type ProgressListener = (payload: Record<string, unknown>) => void;

let progressListener: ProgressListener | null = null;
const eventsOn = vi.fn((event: string, listener: ProgressListener) => {
  if (event === 'scan:progress') progressListener = listener;
  return () => {
    progressListener = null;
  };
});
const scanStart = vi.fn();

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  createDatasourceEvents: () => ({ on: eventsOn }),
  createDatasourceClient: () => ({
    'scan:start': scanStart,
    'scan:cancel': vi.fn(),
    refresh: vi.fn(),
  }),
}));

const { useDataSourceScan } =
  await import('../../../../src/renderer/src/hooks/integrations/useDataSourceScan');

const BASE_PAYLOAD = {
  status: 'error',
  total_emails: 200,
  scanned_emails: 80,
  discovered_contacts: 4,
  duplicates_skipped: 1,
  started_at: '2026-10-16T08:00:00.000Z',
  error_message: 'Consent for Gmail is missing or has been withdrawn',
};

function emit(payload: Record<string, unknown>) {
  expect(progressListener).not.toBeNull();
  act(() => {
    progressListener!(payload);
  });
}

describe('useDataSourceScan progress transform (DW-202)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    progressListener = null;
    scanStart.mockResolvedValue({ success: true });
  });

  it('subscribes to scan:progress on the source channel', () => {
    renderHook(() => useDataSourceScan('gmail'));
    expect(eventsOn).toHaveBeenCalledWith(
      'scan:progress',
      expect.any(Function)
    );
  });

  it('maps error_code to errorCode alongside errorMessage', () => {
    const { result } = renderHook(() => useDataSourceScan('gmail'));

    emit({ ...BASE_PAYLOAD, error_code: 'CONSENT_REQUIRED' });

    expect(result.current.hasError).toBe(true);
    expect(result.current.progress).toMatchObject({
      status: 'error',
      scannedEmails: 80,
      errorMessage: 'Consent for Gmail is missing or has been withdrawn',
      errorCode: 'CONSENT_REQUIRED',
    });
  });

  it('maps CONSENT_UNAVAILABLE', () => {
    const { result } = renderHook(() => useDataSourceScan('gmail'));

    emit({ ...BASE_PAYLOAD, error_code: 'CONSENT_UNAVAILABLE' });

    expect(result.current.progress.errorCode).toBe('CONSENT_UNAVAILABLE');
  });

  it('leaves errorCode undefined when the payload carries none', () => {
    const { result } = renderHook(() => useDataSourceScan('gmail'));

    emit({ ...BASE_PAYLOAD, error_message: 'Rate limit exceeded' });

    expect(result.current.progress.errorMessage).toBe('Rate limit exceeded');
    expect(result.current.progress.errorCode).toBeUndefined();
  });

  it('a new scan clears a previous errorCode', async () => {
    const { result } = renderHook(() => useDataSourceScan('gmail'));
    emit({ ...BASE_PAYLOAD, error_code: 'CONSENT_REQUIRED' });

    await act(async () => {
      await result.current.startScan();
    });

    expect(scanStart).toHaveBeenCalledTimes(1);
    expect(result.current.progress.status).toBe('scanning');
    expect(result.current.progress.errorCode).toBeUndefined();
  });
});
